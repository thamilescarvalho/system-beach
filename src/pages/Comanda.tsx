// src/pages/Comanda.tsx
import { useState, useMemo, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Header } from '../components/Header';
import { ModalDetalheProduto } from '../components/ModalDetalheProduto';
import { useAppContext, NOME_PADRAO_SISTEMA } from '../context/AppContext';
import { imprimirCupomTermico } from '../utils/impressoraTermica';
import {
  MAPA_ICONES_CATEGORIA,
  temIconeCategoriaRegistrado,
} from '../utils/iconesCategoria';
import { MenuSimplesDropdown } from '../components/financeiro/BotaoEmojiFiltro';
import type {
  Produto,
  ItemComanda,
  Pagamento,
  MetodoPagamento,
  Categoria,
  SubComandaMesa
} from '../types';
import {
  COMANDA_ID_PADRAO,
  criarIdComandaPorCartao,
  ehComandaAvulsa,
  extrairSubcomandasDaMesa,
  formatarIdentificacaoLocal,
  limparNumeroCartao,
  obterNumeroCartaoAvulsa,
  serializarSubcomandasParaNomeCliente
} from '../utils/comandasUtils';
import { resolverSetorProduto } from '../utils/setorProducao';
import { podeAcessarMesa } from '../utils/permissoes';
import * as LucideIcons from '../utils/lucideIcons';

function obterNomeIconeLucideCategoria(nomeCategoria?: string, nomeIcone?: string): string {
  if (temIconeCategoriaRegistrado(nomeIcone)) {
    return nomeIcone!;
  }

  const nome = (nomeCategoria || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  if (nome.includes('CAIPIRINHA') || nome.includes('DRINK') || nome.includes('COQUET')) return 'Martini';
  if (nome.includes('CERVEJA') || nome.includes('CHOPP')) return 'Beer';
  if (nome.includes('VINHO')) return 'Wine';
  if (
    nome.includes('DESTILAD') ||
    nome.includes('WHISKY') ||
    nome.includes('VODKA') ||
    nome.includes('DOSE') ||
    nome.includes('CACHACA') ||
    nome.includes('GIN')
  ) {
    return 'GlassWater';
  }
  if (nome.includes('BEBIDA') || nome.includes('REFRI') || nome.includes('SUCO') || nome.includes('AGUA')) {
    return 'CupSoda';
  }
  if (nome.includes('CAFE')) return 'Coffee';
  if (
    nome.includes('CAMARAO') ||
    nome.includes('PEIXE') ||
    nome.includes('PORC') ||
    nome.includes('PETISC') ||
    nome.includes('FRIT')
  ) {
    return 'Fish';
  }
  if (nome.includes('PIZZA')) return 'Pizza';
  if (nome.includes('LANCHE') || nome.includes('HAMBURG') || nome.includes('SANDUICH')) return 'Sandwich';
  if (nome.includes('CARNE') || nome.includes('CHURRASC') || nome.includes('ESPET')) return 'Beef';
  if (nome.includes('SALAD')) return 'Salad';
  if (nome.includes('SOPA') || nome.includes('CALDO')) return 'Soup';
  if (nome.includes('REFEI') || nome.includes('ALMOC') || nome.includes('PRATO') || nome.includes('JANT')) {
    return 'UtensilsCrossed';
  }
  if (nome.includes('BOLO') || nome.includes('TORTA')) return 'CakeSlice';
  if (nome.includes('SOBREMES') || nome.includes('DOCE') || nome.includes('SORVET') || nome.includes('ACAI')) {
    return 'IceCreamCone';
  }
  if (nome.includes('GUARDA') || nome.includes('PRAIA') || nome.includes('ALUGUEL') || nome.includes('CADEIRA')) {
    return 'Umbrella';
  }
  if (nome.includes('GELO')) return 'Snowflake';

  return nomeIcone || 'Package';
}

interface IconeCategoriaProps {
  nomeCategoria: string;
  categorias: Categoria[];
  className?: string;
  size?: number;
}

function IconeCategoria({ nomeCategoria, categorias, className = '', size = 20 }: IconeCategoriaProps) {
  const categoriaDoBanco = categorias.find(
    (c) => c.nome.toLowerCase() === nomeCategoria.toLowerCase()
  );
  const iconeNome = obterNomeIconeLucideCategoria(nomeCategoria, categoriaDoBanco?.icone);
  const IconeComponente = MAPA_ICONES_CATEGORIA[iconeNome] || LucideIcons.Package;

  return <IconeComponente className={className} size={size} strokeWidth={1.75} />;
}

const extrairNomeCategoria = (categoria: unknown): string => {
  if (typeof categoria === 'object' && categoria !== null && 'nome' in categoria) {
    return String((categoria as Record<string, unknown>).nome);
  }
  return String(categoria);
};

const agruparItensParaInterface = (
  itens: ItemComanda[],
  fallbackComandaId = COMANDA_ID_PADRAO,
  fallbackNumeroComanda = '',
  fallbackNomeCliente = ''
): ItemComanda[] => {
  const mapa = new Map<string, ItemComanda>();

  itens.forEach((item) => {
    const cmdId = item.comandaId || fallbackComandaId;
    const prodId = item.produto.id;
    const chave = `${cmdId}__${prodId}`;

    if (mapa.has(chave)) {
      const existente = mapa.get(chave)!;

      let novoStatus: 'pronto' | 'pendente' | 'preparo' | 'entregue';
      if (existente.statusCozinha === 'pronto' || item.statusCozinha === 'pronto') {
        novoStatus = 'pronto';
      } else if (existente.statusCozinha === 'pendente' || item.statusCozinha === 'pendente') {
        novoStatus = 'pendente';
      } else if (existente.statusCozinha === 'preparo' || item.statusCozinha === 'preparo') {
        novoStatus = 'preparo';
      } else {
        novoStatus = 'entregue';
      }

      mapa.set(chave, {
        ...existente,
        comandaId: cmdId,
        numeroComanda: item.numeroComanda || existente.numeroComanda || fallbackNumeroComanda,
        nomeClienteComanda:
          item.nomeClienteComanda || existente.nomeClienteComanda || fallbackNomeCliente,
        quantidade: existente.quantidade + item.quantidade,
        statusCozinha: novoStatus,
        origemPedido:
          existente.origemPedido === 'qrcode' || item.origemPedido === 'qrcode'
            ? 'qrcode'
            : existente.origemPedido,
        observacao: item.observacao
          ? existente.observacao && existente.observacao !== item.observacao
            ? `${existente.observacao} | ${item.observacao}`
            : item.observacao
          : existente.observacao
      });
    } else {
      mapa.set(chave, {
        ...item,
        comandaId: cmdId,
        numeroComanda: item.numeroComanda || fallbackNumeroComanda,
        nomeClienteComanda: item.nomeClienteComanda || fallbackNomeCliente
      });
    }
  });
  return Array.from(mapa.values());
};

function calcularAlteracoesPendentes(
  mesaAtual: ReturnType<typeof useAppContext>['mesas'][number] | undefined,
  mesaIdCarregada: number | null,
  subcomandas: SubComandaMesa[],
  itensPedidos: ItemComanda[]
): boolean {
  if (!mesaAtual || mesaAtual.numero !== mesaIdCarregada) return false;

  const nomeAtualSerializado =
    subcomandas.length === 1 && !subcomandas[0].numeroComanda
      ? subcomandas[0].nomeCliente.trim()
      : serializarSubcomandasParaNomeCliente(subcomandas);
  if (nomeAtualSerializado !== (mesaAtual.nomeCliente || '').trim()) return true;

  const subPrincipal = extrairSubcomandasDaMesa(mesaAtual)[0];
  const fallbackId =
    subPrincipal?.id ||
    (ehComandaAvulsa(mesaAtual.numero)
      ? criarIdComandaPorCartao(obterNumeroCartaoAvulsa(mesaAtual.numero))
      : COMANDA_ID_PADRAO);
  const originais = agruparItensParaInterface(
    mesaAtual.itens || [],
    fallbackId,
    subPrincipal?.numeroComanda || '',
    subPrincipal?.nomeCliente || ''
  );
  if (originais.length !== itensPedidos.length) return true;

  const mapaOriginais = new Map(
    originais.map((i) => [`${i.comandaId || fallbackId}__${i.produto.id}`, i])
  );
  return itensPedidos.some((atual) => {
    const chave = `${atual.comandaId || fallbackId}__${atual.produto.id}`;
    const orig = mapaOriginais.get(chave);
    if (!orig) return true;
    return (
      orig.quantidade !== atual.quantidade ||
      (orig.observacao || '') !== (atual.observacao || '')
    );
  });
}

export function Comanda() {
  const { idMesa } = useParams();
  const [searchParams] = useSearchParams();
  const comandaQueryParam = searchParams.get('comanda');
  const navigate = useNavigate();
  const contexto = useAppContext();

  const numeroMesaAtual = Number(idMesa);
  const infoLocal = formatarIdentificacaoLocal(numeroMesaAtual);
  const mesaAtual = contexto.mesas.find((m) => m.numero === numeroMesaAtual);
  const acessoNegadoMesa = Boolean(
    mesaAtual && !podeAcessarMesa(contexto.garcomLogado, mesaAtual)
  );
  const categorias = useMemo(() => contexto.categorias || [], [contexto.categorias]);

  useEffect(() => {
    if (acessoNegadoMesa) {
      navigate('/mesas', {
        replace: true,
        state: { alertaAcesso: 'Este guarda-sol está sendo atendido por outro garçom.' }
      });
    }
  }, [acessoNegadoMesa, navigate]);

  const [itensPedidos, setItensPedidos] = useState<ItemComanda[]>([]);
  const [subcomandas, setSubcomandas] = useState<SubComandaMesa[]>([]);
  const [comandaAtivaId, setComandaAtivaId] = useState<string>(COMANDA_ID_PADRAO);
  const [visaoGeralMesa, setVisaoGeralMesa] = useState(false);
  const [mesaIdCarregada, setMesaIdCarregada] = useState<number | null>(null);

  const [modalListaComandasAberto, setModalListaComandasAberto] = useState(false);
  const [comandaListaExpandidaId, setComandaListaExpandidaId] = useState<string | null>(null);
  const [buscaListaComandas, setBuscaListaComandas] = useState('');
  const [cupomVisualSubcomanda, setCupomVisualSubcomanda] = useState<SubComandaMesa | null>(null);

  const [modalSubcomanda, setModalSubcomanda] = useState<{
    aberto: boolean;
    editandoId?: string;
  }>({ aberto: false });
  const [subCartaoInput, setSubCartaoInput] = useState('');
  const [subNomeInput, setSubNomeInput] = useState('');
  const [erroSubcomanda, setErroSubcomanda] = useState<string | null>(null);
  const [salvandoSubcomanda, setSalvandoSubcomanda] = useState(false);

  useEffect(() => {
    if (mesaAtual && mesaAtual.numero !== mesaIdCarregada && !acessoNegadoMesa) {
      const id = setTimeout(() => {
        const subsExtraidas = extrairSubcomandasDaMesa(mesaAtual);
        const listaInicial: SubComandaMesa[] =
          subsExtraidas.length > 0
            ? subsExtraidas
            : [
                {
                  id: ehComandaAvulsa(mesaAtual.numero)
                    ? criarIdComandaPorCartao(obterNumeroCartaoAvulsa(mesaAtual.numero))
                    : COMANDA_ID_PADRAO,
                  numeroComanda: ehComandaAvulsa(mesaAtual.numero)
                    ? obterNumeroCartaoAvulsa(mesaAtual.numero)
                    : '',
                  nomeCliente: '',
                  criadoEm: new Date().toISOString()
                }
              ];

        const principal = listaInicial[0];
        const queryValida =
          comandaQueryParam && listaInicial.some((s) => s.id === comandaQueryParam)
            ? comandaQueryParam
            : null;

        setSubcomandas(listaInicial);
        if (queryValida) {
          setComandaAtivaId(queryValida);
          setVisaoGeralMesa(false);
        } else {
          setComandaAtivaId((atual) =>
            listaInicial.some((s) => s.id === atual) ? atual : principal.id
          );
          setVisaoGeralMesa(listaInicial.length > 1);
        }
        setItensPedidos(
          agruparItensParaInterface(
            mesaAtual.itens || [],
            principal.id,
            principal.numeroComanda,
            principal.nomeCliente
          )
        );
        setMesaIdCarregada(mesaAtual.numero);
      }, 0);
      return () => clearTimeout(id);
    }
  }, [mesaAtual, mesaIdCarregada, comandaQueryParam, acessoNegadoMesa]);

  useEffect(() => {
    if (
      mesaIdCarregada === numeroMesaAtual &&
      comandaQueryParam &&
      subcomandas.some((s) => s.id === comandaQueryParam)
    ) {
      const id = setTimeout(() => {
        setComandaAtivaId(comandaQueryParam);
        setVisaoGeralMesa(false);
      }, 0);
      return () => clearTimeout(id);
    }
  }, [comandaQueryParam, mesaIdCarregada, numeroMesaAtual, subcomandas]);

  const modoVisaoGeralAtivo = visaoGeralMesa && subcomandas.length > 1;

  const subcomandaAtiva: SubComandaMesa = useMemo(() => {
    const encontrada = subcomandas.find((s) => s.id === comandaAtivaId);
    if (encontrada) return encontrada;
    if (subcomandas.length > 0) return subcomandas[0];
    return {
      id: COMANDA_ID_PADRAO,
      numeroComanda: ehComandaAvulsa(numeroMesaAtual)
        ? obterNumeroCartaoAvulsa(numeroMesaAtual)
        : '',
      nomeCliente: '',
      criadoEm: ''
    };
  }, [subcomandas, comandaAtivaId, numeroMesaAtual]);

  const nomeCliente = subcomandaAtiva.nomeCliente;

  const itensDaSubcomandaAtiva = useMemo(
    () =>
      itensPedidos.filter(
        (item) => (item.comandaId || COMANDA_ID_PADRAO) === subcomandaAtiva.id
      ),
    [itensPedidos, subcomandaAtiva.id]
  );

  const itensListaExibicao = modoVisaoGeralAtivo ? itensPedidos : itensDaSubcomandaAtiva;

  const temProntoPendenteComanda = useMemo(
    () =>
      itensPedidos.some(
        (i) =>
          i.statusCozinha === 'pronto' &&
          (modoVisaoGeralAtivo || (i.comandaId || COMANDA_ID_PADRAO) !== subcomandaAtiva.id)
      ),
    [itensPedidos, modoVisaoGeralAtivo, subcomandaAtiva.id]
  );

  const subcomandasFiltradasLista = useMemo(() => {
    const termo = buscaListaComandas.trim().toLowerCase();
    if (!termo) return subcomandas;
    return subcomandas.filter(
      (s) =>
        (s.numeroComanda || '').toLowerCase().includes(termo) ||
        (s.nomeCliente || '').toLowerCase().includes(termo)
    );
  }, [subcomandas, buscaListaComandas]);

  const dadosCupomVisual = useMemo(() => {
    if (!cupomVisualSubcomanda) return null;
    const itensCupom = itensPedidos.filter(
      (i) => (i.comandaId || COMANDA_ID_PADRAO) === cupomVisualSubcomanda.id
    );
    const totalCupom = itensCupom.reduce(
      (acc, i) => acc + i.produto.preco * i.quantidade,
      0
    );
    const qtdCupom = itensCupom.reduce((acc, i) => acc + i.quantidade, 0);
    return { itensCupom, totalCupom, qtdCupom };
  }, [cupomVisualSubcomanda, itensPedidos]);

  const cardapioAtivo = useMemo(() => (contexto.produtos || []).filter(p => p.ativo !== false && p.id !== 999), [contexto.produtos]);
  
  const categoriasDisponiveis = useMemo(() => {
    if (categorias && categorias.length > 0) {
      return [...categorias]
        .sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
        .map(c => c.nome.trim().toUpperCase());
    }
    return Array.from(new Set(cardapioAtivo.map(p => extrairNomeCategoria(p.categoria).trim().toUpperCase())));
  }, [categorias, cardapioAtivo]);

  const [categoriaAtiva, setCategoriaAtiva] = useState<string | null>(null);
  const [subcategoriaAtiva, setSubcategoriaAtiva] = useState<string | null>(null);
  const [buscaCardapio, setBuscaCardapio] = useState('');
  const [produtoDetalheGarcom, setProdutoDetalheGarcom] = useState<Produto | null>(null);
  const [mostrarItens, setMostrarItens] = useState(false);
  const [statusSalvo, setStatusSalvo] = useState(false);

  const [mensagemToast, setMensagemToast] = useState<{
    texto: string;
    tipo: 'info' | 'alerta';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const dispararToast = (texto: string, tipo: 'info' | 'alerta' = 'info') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setMensagemToast({ texto, tipo });
    toastTimerRef.current = window.setTimeout(() => {
      setMensagemToast(null);
      toastTimerRef.current = null;
    }, 2500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);
  
  const [etapaModal, setEtapaModal] = useState<0 | 1 | 2>(0);
  const [itemEditandoObs, setItemEditandoObs] = useState<ItemComanda | null>(null);
  const [textoObs, setTextoObs] = useState('');
  
  const [valorTaxa, setValorTaxa] = useState<number>(0);
  const [inputTaxa, setInputTaxa] = useState<string>('');
  const [tipoDesconto, setTipoDesconto] = useState<'fixo' | 'porcentagem'>('fixo');
  const [inputDesconto, setInputDesconto] = useState<string>('');
  
  const [pagamentosLancados, setPagamentosLancados] = useState<Pagamento[]>([]);
  const [valorDigitado, setValorDigitado] = useState('');
  const [consumoAberto, setConsumoAberto] = useState(false);
  const [divisaoPessoas, setDivisaoPessoas] = useState<number>(1);
  const [modalTransferirAberto, setModalTransferirAberto] = useState<boolean>(false);
  const [transferindoMesa, setTransferindoMesa] = useState<boolean>(false);
  const [alertaValor, setAlertaValor] = useState<{
    tipo: 'menor' | 'maior';
    lancado: number;
    total: number;
    diferenca: number;
  } | null>(null);

  const mesasLivres = useMemo(
    () =>
      (contexto.mesas || []).filter(
        (m) => !ehComandaAvulsa(m.numero) && m.status === 'livre' && m.numero !== numeroMesaAtual
      ),
    [contexto.mesas, numeroMesaAtual]
  );

  const obterNomeSerializado = (listaSubs: SubComandaMesa[]): string => {
    if (listaSubs.length === 1 && !listaSubs[0].numeroComanda) {
      return listaSubs[0].nomeCliente.trim();
    }
    return serializarSubcomandasParaNomeCliente(listaSubs);
  };

  const handleTransferirParaMesa = async (numeroDestino: number) => {
    if (transferindoMesa) return;
    setTransferindoMesa(true);
    try {
      await contexto.salvarComanda(
        numeroMesaAtual,
        itensPedidos,
        obterNomeSerializado(subcomandas)
      );
      await contexto.transferirMesa(numeroMesaAtual, numeroDestino);
      setModalTransferirAberto(false);
      setMesaIdCarregada(null);
      navigate(`/comanda/${numeroDestino}`, { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao transferir guarda-sol.';
      dispararToast(msg, 'alerta');
    } finally {
      setTransferindoMesa(false);
    }
  };

  const abrirModalNovaSubcomanda = () => {
    setSubCartaoInput('');
    setSubNomeInput('');
    setErroSubcomanda(null);
    setModalSubcomanda({ aberto: true });
  };

  const abrirModalEditarSubcomanda = (sub: SubComandaMesa) => {
    setSubCartaoInput(sub.numeroComanda || '');
    setSubNomeInput(sub.nomeCliente || '');
    setErroSubcomanda(null);
    setModalSubcomanda({ aberto: true, editandoId: sub.id });
  };

  const handleConfirmarSubcomanda = async () => {
    if (salvandoSubcomanda) return;
    const editandoId = modalSubcomanda.editandoId;
    const subOriginal = editandoId ? subcomandas.find((s) => s.id === editandoId) : undefined;
    const permiteSemNumero = Boolean(
      editandoId &&
        ((subcomandas.length === 1 && !subOriginal?.numeroComanda) ||
          subOriginal?.id.startsWith('cmd_cli_'))
    );

    const cartaoLimpo = limparNumeroCartao(subCartaoInput);
    const nomeLimpo = subNomeInput.replace(/\|/g, ' ').trim().toUpperCase();

    if (!cartaoLimpo && (!permiteSemNumero || subCartaoInput.trim().length > 0)) {
      setErroSubcomanda('Informe o número da comanda (1 a 99999).');
      return;
    }
    if (!nomeLimpo) {
      setErroSubcomanda('Informe o nome do cliente para identificar a comanda.');
      return;
    }

    if (cartaoLimpo) {
      const conflitoLocal = subcomandas.find(
        (s) => s.id !== editandoId && limparNumeroCartao(s.numeroComanda) === cartaoLimpo
      );
      if (conflitoLocal) {
        setErroSubcomanda(`A comanda #${cartaoLimpo} já está aberta nesta mesa.`);
        return;
      }
    }

    setSalvandoSubcomanda(true);
    try {
      if (cartaoLimpo) {
        const validacaoGlobal = await contexto.verificarCartaoComandaDisponivelRealtime(
          cartaoLimpo,
          editandoId
        );
        if (!validacaoGlobal.disponivel) {
          setErroSubcomanda(
            `A comanda #${cartaoLimpo} já está em uso em ${validacaoGlobal.localConflito}. Escolha outro número.`
          );
          setSalvandoSubcomanda(false);
          return;
        }
      }

      const novoId = cartaoLimpo ? criarIdComandaPorCartao(cartaoLimpo) : COMANDA_ID_PADRAO;
      let novasSubs: SubComandaMesa[];
      let novosItens: ItemComanda[];

      if (editandoId) {
        novasSubs = subcomandas.map((s) =>
          s.id === editandoId
            ? { ...s, id: novoId, numeroComanda: cartaoLimpo, nomeCliente: nomeLimpo }
            : s
        );
        novosItens = itensPedidos.map((item) =>
          (item.comandaId || COMANDA_ID_PADRAO) === editandoId
            ? {
                ...item,
                comandaId: novoId,
                numeroComanda: cartaoLimpo,
                nomeClienteComanda: nomeLimpo
              }
            : item
        );
      } else {
        const nova: SubComandaMesa = {
          id: novoId,
          numeroComanda: cartaoLimpo,
          nomeCliente: nomeLimpo,
          criadoEm: new Date().toISOString()
        };
        novasSubs = [...subcomandas, nova];
        novosItens = itensPedidos;
      }

      await contexto.salvarComanda(numeroMesaAtual, novosItens, obterNomeSerializado(novasSubs));
      setSubcomandas(novasSubs);
      setItensPedidos(novosItens);
      setComandaAtivaId(novoId);
      setVisaoGeralMesa(false);
      setComandaListaExpandidaId(novoId);
      setModalSubcomanda({ aberto: false });
      if (!editandoId) {
        setModalListaComandasAberto(false);
      }
      dispararToast(
        editandoId
          ? `${cartaoLimpo ? `Comanda #${cartaoLimpo}` : 'Cliente'} atualizado!`
          : `Comanda #${cartaoLimpo} aberta para ${nomeLimpo}!`
      );
    } catch (err) {
      setErroSubcomanda(err instanceof Error ? err.message : 'Erro ao gravar comanda.');
    } finally {
      setSalvandoSubcomanda(false);
    }
  };

  const handleRemoverSubcomandaVazia = async (subId: string) => {
    if (subcomandas.length <= 1) return;
    const temItens = itensPedidos.some((i) => (i.comandaId || COMANDA_ID_PADRAO) === subId);
    if (temItens) {
      dispararToast('Feche ou zere os itens antes de remover a comanda.', 'alerta');
      return;
    }
    const novasSubs = subcomandas.filter((s) => s.id !== subId);
    setSubcomandas(novasSubs);
    if (comandaAtivaId === subId) {
      setComandaAtivaId(novasSubs[0].id);
    }
    try {
      await contexto.salvarComanda(
        numeroMesaAtual,
        itensPedidos,
        obterNomeSerializado(novasSubs)
      );
      dispararToast('Comanda removida da mesa.');
    } catch (err) {
      dispararToast(err instanceof Error ? err.message : 'Erro ao atualizar mesa.', 'alerta');
    }
  };

  const manipularProduto = (produto: Produto, acao: 'mais' | 'menos', comandaIdExplicito?: string) => {
    if (acao === 'mais' && !comandaIdExplicito && modoVisaoGeralAtivo) {
      setComandaListaExpandidaId(subcomandaAtiva.id);
      setBuscaListaComandas('');
      setModalListaComandasAberto(true);
      dispararToast('Selecione em qual comanda deseja lançar o item', 'alerta');
      return;
    }

    const alvoComandaId = comandaIdExplicito || subcomandaAtiva.id;
    const subAlvo = subcomandas.find((s) => s.id === alvoComandaId) || subcomandaAtiva;

    setItensPedidos((prev) => {
      const existe = prev.find(
        (item) =>
          item.produto.id === produto.id &&
          (item.comandaId || COMANDA_ID_PADRAO) === alvoComandaId
      );

      if (acao === 'mais') {
        if (produto.estoque !== undefined) {
          const qtdJaSalvaNaMesa = (mesaAtual?.itens || [])
            .filter((i) => i.produto.id === produto.id)
            .reduce((acc, i) => acc + i.quantidade, 0);
          const qtdTotalNaMesa = prev
            .filter((i) => i.produto.id === produto.id)
            .reduce((acc, i) => acc + i.quantidade, 0);
          const qtdAdicionalNaoSalva = Math.max(0, qtdTotalNaMesa - qtdJaSalvaNaMesa);
          if (qtdAdicionalNaoSalva >= produto.estoque) {
            dispararToast(
              `Sem estoque! Restam ${produto.estoque} un. de ${produto.nome.toUpperCase()}.`,
              'alerta'
            );
            return prev;
          }
        }
        dispararToast(`+1 ${produto.nome.toUpperCase()} adicionado`);
        if (existe) {
          return prev.map((item) =>
            item.produto.id === produto.id &&
            (item.comandaId || COMANDA_ID_PADRAO) === alvoComandaId
              ? { ...item, quantidade: item.quantidade + 1 }
              : item
          );
        }
        return [
          ...prev,
          {
            id: `item_ui_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            produto,
            quantidade: 1,
            statusCozinha: 'pendente',
            comandaId: subAlvo.id,
            numeroComanda: subAlvo.numeroComanda,
            nomeClienteComanda: subAlvo.nomeCliente
          }
        ];
      }

      if (!existe) return prev;
      dispararToast(`${produto.nome.toUpperCase()} atualizado`);
      if (existe.quantidade > 1) {
        return prev.map((item) =>
          item.produto.id === produto.id &&
          (item.comandaId || COMANDA_ID_PADRAO) === alvoComandaId
            ? { ...item, quantidade: item.quantidade - 1 }
            : item
        );
      }
      return prev.filter(
        (item) =>
          !(
            item.produto.id === produto.id &&
            (item.comandaId || COMANDA_ID_PADRAO) === alvoComandaId
          )
      );
    });
  };

  const salvarObservacao = () => {
    if (itemEditandoObs) {
      const cmdAlvo = itemEditandoObs.comandaId || COMANDA_ID_PADRAO;
      setItensPedidos((prev) =>
        prev.map((item) =>
          item.id === itemEditandoObs.id && (item.comandaId || COMANDA_ID_PADRAO) === cmdAlvo
            ? { ...item, observacao: textoObs.trim() === '' ? undefined : textoObs }
            : item
        )
      );
      setItemEditandoObs(null);
      setTextoObs('');
      dispararToast('Nota salva com sucesso!');
    }
  };

  const marcarComoEntregue = (produtoId: number, comandaIdAlvo = subcomandaAtiva.id) => {
    const lotesProntosNoBanco =
      mesaAtual?.itens?.filter(
        (i) =>
          i.produto.id === produtoId &&
          i.statusCozinha === 'pronto' &&
          (i.comandaId || COMANDA_ID_PADRAO) === comandaIdAlvo
      ) || [];

    if (lotesProntosNoBanco.length > 0 && contexto.atualizarStatusLoteCozinha) {
      void contexto.atualizarStatusLoteCozinha(
        numeroMesaAtual,
        lotesProntosNoBanco.map((i) => i.id),
        'entregue'
      );
    }

    setItensPedidos((prev) =>
      prev.map((item) =>
        item.produto.id === produtoId &&
        (item.comandaId || COMANDA_ID_PADRAO) === comandaIdAlvo
          ? { ...item, statusCozinha: 'entregue' }
          : item
      )
    );
    dispararToast('Item marcado como entregue!');
  };

  const valorTotalMenu = itensDaSubcomandaAtiva.reduce(
    (total, item) => total + item.produto.preco * item.quantidade,
    0
  );
  const quantidadeTotalItens = itensDaSubcomandaAtiva.reduce(
    (total, item) => total + item.quantidade,
    0
  );
  const valorTotalGeralMesa = itensPedidos.reduce(
    (total, item) => total + item.produto.preco * item.quantidade,
    0
  );
  const quantidadeTotalItensMesa = itensPedidos.reduce(
    (total, item) => total + item.quantidade,
    0
  );
  
  const taxaDigitada = useMemo(() => {
    const limpo = inputTaxa.replace(',', '.');
    const num = parseFloat(limpo);
    return isNaN(num) || num < 0 ? 0 : num;
  }, [inputTaxa]);

  const descontoCalculado = useMemo(() => {
    const limpo = inputDesconto.replace(',', '.');
    const num = parseFloat(limpo);
    if (isNaN(num) || num <= 0) return 0;
    if (tipoDesconto === 'porcentagem') {
      const pct = Math.min(100, Math.max(0, num));
      return (valorTotalMenu * pct) / 100;
    }
    return Math.min(valorTotalMenu + taxaDigitada, num);
  }, [inputDesconto, tipoDesconto, valorTotalMenu, taxaDigitada]);

  const totalCobrarFinal = useMemo(() => {
    return Math.max(0, (valorTotalMenu + taxaDigitada) - descontoCalculado);
  }, [valorTotalMenu, taxaDigitada, descontoCalculado]);

  const totalJaPago = useMemo(() => {
    return pagamentosLancados.reduce((acc, pag) => acc + pag.valor, 0);
  }, [pagamentosLancados]);

  const faltaPagar = useMemo(() => {
    const diff = totalCobrarFinal - totalJaPago;
    return diff > 0.009 ? diff : 0;
  }, [totalCobrarFinal, totalJaPago]);

  const troco = useMemo(() => {
    const excesso = totalJaPago - totalCobrarFinal;
    return excesso > 0.009 ? excesso : 0;
  }, [totalJaPago, totalCobrarFinal]);

  const handleConfirmarPedido = async () => {
    if (idMesa) {
      await contexto.salvarComanda(
        numeroMesaAtual,
        itensPedidos,
        obterNomeSerializado(subcomandas)
      );
      setStatusSalvo(true);
      dispararToast('Comanda salva com sucesso!');
      setTimeout(() => setStatusSalvo(false), 2000);
    }
  };

  const abrirModalFechamento = (subIdOpcional?: string) => {
    if (subIdOpcional) {
      setComandaAtivaId(subIdOpcional);
      setVisaoGeralMesa(false);
    }
    setInputTaxa(valorTaxa > 0 ? valorTaxa.toString() : '');
    setInputDesconto('');
    setPagamentosLancados([]);
    setValorDigitado('');
    setConsumoAberto(false);
    setAlertaValor(null);
    setEtapaModal(1);
  };

  const avancaParaPagamento = () => {
    setValorTaxa(taxaDigitada);
    setPagamentosLancados([]); 
    setValorDigitado('');
    setAlertaValor(null);
    setEtapaModal(2);
  };

  const imprimirCupomSubcomanda = async (
    sub: SubComandaMesa,
    itensAlvo: ItemComanda[],
    opcoes?: {
      taxa?: number;
      desconto?: number;
      total?: number;
      pagamentos?: Pagamento[];
      trocoValor?: number;
      isPreConta?: boolean;
    }
  ) => {
    const subtotalCalc = itensAlvo.reduce(
      (acc, item) => acc + item.produto.preco * item.quantidade,
      0
    );
    const taxa = opcoes?.taxa ?? 0;
    const desconto = opcoes?.desconto ?? 0;
    const total = opcoes?.total ?? Math.max(0, subtotalCalc + taxa - desconto);
    const pagamentos = opcoes?.pagamentos ?? [];

    await imprimirCupomTermico({
      nomeEstabelecimento:
        contexto.dadosEmpresa?.nome_exibicao ||
        contexto.dadosEmpresa?.nome_fantasia ||
        NOME_PADRAO_SISTEMA,
      documentoEstabelecimento: contexto.dadosEmpresa?.documento || undefined,
      telefoneEstabelecimento: contexto.dadosEmpresa?.telefone || undefined,
      numeroMesa: numeroMesaAtual,
      numeroComanda: sub.numeroComanda || undefined,
      nomeCliente: sub.nomeCliente.trim() || 'Consumidor',
      garcomNome: contexto.garcomLogado?.nome || 'Equipe',
      itens: itensAlvo,
      subtotal: subtotalCalc,
      taxaGuardaSol: taxa,
      desconto,
      totalFinal: total,
      pagamentos,
      troco: opcoes?.trocoValor ?? 0,
      isPreConta: opcoes?.isPreConta ?? pagamentos.length === 0
    });
  };

  const handleImprimirComanda = async () => {
    await imprimirCupomSubcomanda(subcomandaAtiva, itensDaSubcomandaAtiva, {
      taxa: taxaDigitada,
      desconto: descontoCalculado,
      total: totalCobrarFinal,
      pagamentos: pagamentosLancados,
      trocoValor: troco,
      isPreConta: pagamentosLancados.length === 0
    });
  };

  const handleAdicionarPagamento = (metodo: MetodoPagamento) => {
    const valorAAdicionar = parseFloat(valorDigitado.replace(',', '.'));
    if (!valorAAdicionar || isNaN(valorAAdicionar) || valorAAdicionar <= 0) {
      if (faltaPagar > 0) {
        setPagamentosLancados(prev => [...prev, { metodo, valor: faltaPagar }]);
        setValorDigitado('');
      }
      return;
    }
    setPagamentosLancados(prev => [...prev, { metodo, valor: valorAAdicionar }]);
    setValorDigitado('');
  };

  const handleRemoverPagamento = (index: number) => {
    setPagamentosLancados(prev => prev.filter((_, i) => i !== index));
  };

  const concluirMesaFinal = async () => {
    const digitadoSemMetodo = parseFloat(valorDigitado.replace(',', '.'));
    const valorLancadoEfetivo =
      pagamentosLancados.length > 0
        ? totalJaPago
        : !isNaN(digitadoSemMetodo) && digitadoSemMetodo > totalCobrarFinal
        ? digitadoSemMetodo
        : totalJaPago;

    const centavosPago = Math.round(valorLancadoEfetivo * 100);
    const centavosTotal = Math.round(totalCobrarFinal * 100);

    if (centavosPago < centavosTotal) {
      setAlertaValor({
        tipo: 'menor',
        lancado: valorLancadoEfetivo,
        total: totalCobrarFinal,
        diferenca: (centavosTotal - centavosPago) / 100,
      });
      return;
    }

    if (centavosPago > centavosTotal) {
      setAlertaValor({
        tipo: 'maior',
        lancado: valorLancadoEfetivo,
        total: totalCobrarFinal,
        diferenca: (centavosPago - centavosTotal) / 100,
      });
      return;
    }

    if (temAlteracoesPendentes) {
      await contexto.salvarComanda(
        numeroMesaAtual,
        itensPedidos,
        obterNomeSerializado(subcomandas)
      );
    }

    const { mesaContinuaOcupada } = await contexto.finalizarSubcomandaMesa({
      numeroMesa: numeroMesaAtual,
      comandaId: subcomandaAtiva.id,
      numeroComanda: subcomandaAtiva.numeroComanda,
      nomeCliente: subcomandaAtiva.nomeCliente,
      itensSubcomanda: itensDaSubcomandaAtiva,
      valorTaxa: taxaDigitada,
      pagamentosRealizados: pagamentosLancados,
      valorDesconto: descontoCalculado
    });

    if (mesaContinuaOcupada) {
      const restantesSubs = subcomandas.filter((s) => s.id !== subcomandaAtiva.id);
      setSubcomandas(restantesSubs);
      setItensPedidos((prev) =>
        prev.filter((i) => (i.comandaId || COMANDA_ID_PADRAO) !== subcomandaAtiva.id)
      );
      if (restantesSubs[0]) {
        setComandaAtivaId(restantesSubs[0].id);
      }
      setEtapaModal(0);
      setPagamentosLancados([]);
      setInputTaxa('');
      setInputDesconto('');
      setValorDigitado('');
      setValorTaxa(0);
      setMesaIdCarregada(null);
      dispararToast(
        `Comanda ${subcomandaAtiva.numeroComanda ? `#${subcomandaAtiva.numeroComanda}` : ''} fechada! Demais comandas seguem abertas.`
      );
      return;
    }

    navigate('/mesas');
  };

  const formatarMoeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const produtosDaCategoriaAtiva = useMemo(() => {
    if (!categoriaAtiva) return [];
    return cardapioAtivo.filter(p => {
      const nomeCat = extrairNomeCategoria(p.categoria);
      return nomeCat.toLowerCase() === categoriaAtiva.toLowerCase();
    });
  }, [cardapioAtivo, categoriaAtiva]);

  const subcategoriasDisponiveis = useMemo(() => {
    const subs = produtosDaCategoriaAtiva.map(p => p.subcategoria).filter(Boolean) as string[];
    return Array.from(new Set(subs)).sort();
  }, [produtosDaCategoriaAtiva]);

  const produtosExibidosMenu = useMemo(() => {
    if (!subcategoriaAtiva) return produtosDaCategoriaAtiva;
    return produtosDaCategoriaAtiva.filter(p => p.subcategoria === subcategoriaAtiva);
  }, [produtosDaCategoriaAtiva, subcategoriaAtiva]);

  const termoBuscaCardapio = buscaCardapio.trim().toLowerCase();
  const produtosBuscaRapida = useMemo(() => {
    if (!termoBuscaCardapio) return [];
    return cardapioAtivo.filter((p) => {
      const catNome = extrairNomeCategoria(p.categoria).toLowerCase();
      const subNome = (p.subcategoria || '').toLowerCase();
      return (
        p.nome.toLowerCase().includes(termoBuscaCardapio) ||
        catNome.includes(termoBuscaCardapio) ||
        subNome.includes(termoBuscaCardapio)
      );
    });
  }, [cardapioAtivo, termoBuscaCardapio]);

  const temAlteracoesPendentes = calcularAlteracoesPendentes(
    mesaAtual,
    mesaIdCarregada,
    subcomandas,
    itensPedidos
  );

  const obterDisponivelGarcom = (produto: Produto): number | null => {
    if (produto.estoque === undefined || produto.estoque === null) return null;
    const qtdJaSalvaNaMesa = (mesaAtual?.itens || [])
      .filter((i) => i.produto.id === produto.id)
      .reduce((acc, i) => acc + i.quantidade, 0);
    const qtdTotalNaMesa = itensPedidos
      .filter((i) => i.produto.id === produto.id)
      .reduce((acc, i) => acc + i.quantidade, 0);
    const qtdAdicionalNaoSalva = Math.max(0, qtdTotalNaMesa - qtdJaSalvaNaMesa);
    return Math.max(0, produto.estoque - qtdAdicionalNaoSalva);
  };

  const adicionarProdutoDetalhadoGarcom = (
    produto: Produto,
    quantidade: number,
    observacao: string
  ) => {
    if (modoVisaoGeralAtivo) {
      setProdutoDetalheGarcom(null);
      setComandaListaExpandidaId(subcomandaAtiva.id);
      setBuscaListaComandas('');
      setModalListaComandasAberto(true);
      dispararToast('Selecione em qual comanda deseja lançar o item', 'alerta');
      return;
    }

    const disponivel = obterDisponivelGarcom(produto);
    if (disponivel !== null && quantidade > disponivel) {
      dispararToast(
        `Sem estoque! Restam ${disponivel} un. de ${produto.nome.toUpperCase()}.`,
        'alerta'
      );
      return;
    }

    const alvoComandaId = subcomandaAtiva.id;
    const obsLimpa = observacao.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140);

    setItensPedidos((prev) => {
      const idxExistente = prev.findIndex((item) => {
        if (item.produto.id !== produto.id) return false;
        if ((item.comandaId || COMANDA_ID_PADRAO) !== alvoComandaId) return false;
        return (item.observacao || '') === obsLimpa;
      });

      if (idxExistente !== -1) {
        return prev.map((item, idx) =>
          idx === idxExistente
            ? { ...item, quantidade: item.quantidade + quantidade }
            : item
        );
      }

      return [
        ...prev,
        {
          id: `item_ui_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          produto,
          quantidade,
          observacao: obsLimpa || undefined,
          statusCozinha: 'pendente',
          comandaId: subcomandaAtiva.id,
          numeroComanda: subcomandaAtiva.numeroComanda,
          nomeClienteComanda: subcomandaAtiva.nomeCliente
        }
      ];
    });

    setProdutoDetalheGarcom(null);
    dispararToast(`+${quantidade}x ${produto.nome.toUpperCase()} adicionado`);
  };

  const renderizarCardProduto = (produto: Produto) => {
    const estaEsgotado = produto.estoque !== undefined && produto.estoque <= 0;
    const catNome = extrairNomeCategoria(produto.categoria);
    const qtdNaMesa = modoVisaoGeralAtivo
      ? itensPedidos
          .filter((i) => i.produto.id === produto.id)
          .reduce((acc, i) => acc + i.quantidade, 0)
      : itensDaSubcomandaAtiva.find((i) => i.produto.id === produto.id)?.quantidade || 0;
    const precoOriginal =
      typeof produto.preco_original === 'number' && produto.preco_original > produto.preco
        ? produto.preco_original
        : null;
    const temPromocao = precoOriginal !== null;
    const descontoPct =
      precoOriginal && precoOriginal > 0
        ? Math.max(1, Math.round(((precoOriginal - produto.preco) / precoOriginal) * 100))
        : 0;
    const temDetalhesExtras = Boolean(
      (produto.descricao && produto.descricao.trim() !== '') ||
        (produto.imagens_extras && produto.imagens_extras.length > 0) ||
        produto.serve_pessoas ||
        produto.destaque_tag
    );

    return (
      <article
        key={produto.id}
        role="button"
        tabIndex={0}
        onClick={() => setProdutoDetalheGarcom(produto)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setProdutoDetalheGarcom(produto);
          }
        }}
        className={`group relative flex flex-col justify-between p-2 sm:p-2.5 rounded-4xl border text-left font-sans transition-all duration-200 cursor-pointer ${
          estaEsgotado
            ? 'bg-slate-50 border-slate-200 opacity-70 hover:opacity-90'
            : 'bg-white border-slate-200/80 shadow-2xs hover:shadow-md hover:border-emerald-300 active:scale-95'
        }`}
      >
        {/* FOTO EM DESTAQUE */}
        <div className="relative w-full aspect-square rounded-3xl bg-slate-50 border border-slate-100/90 overflow-hidden flex items-center justify-center select-none">
          {produto.imagem_url ? (
            <img
              src={produto.imagem_url}
              alt={produto.nome}
              loading="lazy"
              className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 ${
                estaEsgotado ? 'opacity-50 grayscale' : ''
              }`}
            />
          ) : (
            <div
              className={`w-12 h-12 rounded-2xl bg-white border border-slate-200/70 shadow-2xs flex items-center justify-center text-slate-400 transition-transform duration-300 group-hover:scale-105 ${
                estaEsgotado ? 'opacity-40' : ''
              }`}
            >
              <IconeCategoria nomeCategoria={catNome} categorias={categorias} size={22} />
            </div>
          )}

          {temPromocao && !estaEsgotado && (
            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-700 text-white text-xs font-bold shadow-xs leading-none">
              -{descontoPct}%
            </span>
          )}

          {qtdNaMesa > 0 && !estaEsgotado && (
            <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-emerald-900/90 backdrop-blur-xs text-white text-xs font-semibold tabular-nums shadow-xs">
              {qtdNaMesa}x
            </span>
          )}

          {temDetalhesExtras && !estaEsgotado && (
            <span
              title="Toque para ver descrição e fotos"
              className="absolute bottom-2 left-2 w-6 h-6 rounded-full bg-white/90 border border-slate-200/80 text-emerald-700 shadow-2xs flex items-center justify-center"
            >
              <LucideIcons.Info size={12} />
            </span>
          )}

          {estaEsgotado && (
            <span className="absolute inset-x-2 bottom-2 text-center text-xs bg-rose-50/95 border border-rose-200/80 text-rose-600 px-2 py-1 rounded-full font-semibold uppercase tracking-wider backdrop-blur-xs">
              Esgotado
            </span>
          )}
        </div>

        {/* NOME DO PRODUTO */}
        <div className="px-1 pt-2 pb-1 flex-1 flex flex-col justify-start select-none">
          <p
            className={`text-xs font-medium tracking-tight uppercase leading-snug line-clamp-2 min-h-8 ${
              estaEsgotado ? 'text-slate-400 line-through' : 'text-slate-700'
            }`}
          >
            {produto.nome}
          </p>
        </div>

        {/* BARRA INFERIOR COMPACTA COM AÇÃO RÁPIDA +1 */}
        <div className="mt-1 w-full p-1.5 pl-2.5 rounded-3xl bg-slate-100 border border-slate-200/70 flex items-center justify-between gap-1.5 select-none">
          <div className="min-w-0 flex flex-col">
            <div className="flex items-baseline gap-1 min-w-0">
              <span
                className={`text-xs font-semibold tabular-nums leading-none ${
                  temPromocao ? 'text-emerald-800' : 'text-slate-600'
                }`}
              >
                {formatarMoeda(produto.preco)}
              </span>
              {temPromocao && precoOriginal !== null && (
                <span className="text-xs text-slate-400 line-through tabular-nums truncate leading-none">
                  {formatarMoeda(precoOriginal)}
                </span>
              )}
            </div>
            <span
              className={`text-xs font-medium uppercase tracking-wide truncate block mt-0.5 ${
                estaEsgotado ? 'text-rose-400' : 'text-slate-400'
              }`}
            >
              {estaEsgotado ? 'Esgotado' : (produto.subcategoria || 'UNID.')}
            </span>
          </div>

          <button
            type="button"
            disabled={estaEsgotado}
            onClick={(e) => {
              e.stopPropagation();
              if (!estaEsgotado) manipularProduto(produto, 'mais');
            }}
            aria-label={`Lançar +1 ${produto.nome}`}
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 transition-all shadow-2xs ${
              estaEsgotado
                ? 'bg-slate-200/70 text-slate-400 border border-slate-200 cursor-not-allowed'
                : 'bg-white border border-slate-200/90 text-slate-600 hover:text-emerald-800 hover:border-emerald-300 hover:scale-105 active:scale-90 cursor-pointer'
            }`}
          >
            {estaEsgotado ? (
              <LucideIcons.X size={13} strokeWidth={2} />
            ) : (
              <LucideIcons.Plus size={14} strokeWidth={2} />
            )}
          </button>
        </div>
      </article>
    );
  };

  if (acessoNegadoMesa) return null;

  return (
    <div className="min-h-dvh bg-slate-50 font-sans pt-22 sm:pt-24 md:pt-24 md:pl-18 pb-32 lg:pb-28 relative overflow-x-clip select-none">
      
      {/* TOAST DE NOTIFICAÇÃO */}
      {mensagemToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-100 px-4 w-full max-w-md flex justify-center animate-in fade-in slide-in-from-top-4 duration-300 pointer-events-none">
          <div className="bg-slate-900/95 text-white px-5 py-3 rounded-full shadow-xl backdrop-blur-md border border-white/10 flex items-center gap-3 max-w-full">
            <span
              className={`w-2 h-2 rounded-full animate-pulse shrink-0 ${
                mensagemToast.tipo === 'alerta' ? 'bg-amber-400' : 'bg-teal-400'
              }`}
            ></span>
            <span className="text-[11px] font-bold uppercase tracking-widest truncate">
              {mensagemToast.texto}
            </span>
          </div>
        </div>
      )}

      {/* FUNDO */}
      <div
        aria-hidden="true"
        className="fixed top-[-10%] left-[-10%] w-[50vw] h-[50vw] max-w-125 max-h-125 rounded-full pointer-events-none bg-radial from-teal-400/15 to-transparent blur-2xl"
      />
      <div
        aria-hidden="true"
        className="fixed bottom-[-10%] right-[-10%] w-[50vw] h-[50vw] max-w-125 max-h-125 rounded-full pointer-events-none bg-radial from-indigo-400/15 to-transparent blur-2xl"
      />

      <Header />

      <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 md:px-8 relative z-10 flex flex-col lg:grid lg:grid-cols-[1fr_420px] gap-6 lg:gap-8 items-start">
        
        {/* LADO ESQUERDO: MENU / CARDÁPIO */}
        <div className="w-full space-y-5 order-2 lg:order-1">
          {/* BUSCA RÁPIDA DE PRODUTOS */}
          <div className="relative">
            <LucideIcons.Search
              size={15}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={buscaCardapio}
              onChange={(e) => setBuscaCardapio(e.target.value)}
              placeholder="Buscar produto"
              className="w-full h-11 pl-10 pr-9 rounded-full bg-white border border-slate-200 shadow-2xs text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 transition-all"
            />
            {buscaCardapio && (
              <button
                type="button"
                onClick={() => setBuscaCardapio('')}
                aria-label="Limpar busca"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <LucideIcons.X size={14} />
              </button>
            )}
          </div>

          {termoBuscaCardapio ? (
            <section className="space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center justify-between px-2">
                <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  Resultados ({produtosBuscaRapida.length})
                </span>
                <button
                  type="button"
                  onClick={() => setBuscaCardapio('')}
                  className="text-[11px] font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  Limpar busca
                </button>
              </div>
              {produtosBuscaRapida.length === 0 ? (
                <p className="text-center text-[11px] uppercase tracking-widest font-medium text-slate-400 py-10 bg-white rounded-4xl border border-slate-200 border-dashed select-none">
                  <span>Nenhum produto encontrado para &ldquo;{buscaCardapio}&rdquo;.</span>
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
                  {produtosBuscaRapida.map((produto) => renderizarCardProduto(produto))}
                </div>
              )}
            </section>
          ) : !categoriaAtiva ? (
            <section className="space-y-4 animate-in fade-in duration-300">
              <h3 className="flex items-center justify-center gap-3 text-[10px] font-semibold text-slate-400 uppercase tracking-[0.2em] mb-4 select-none">
                <div className="w-12 h-px bg-slate-200"></div> <span>Categorias</span> <div className="w-12 h-px bg-slate-200"></div>
              </h3>
              {categoriasDisponiveis.length === 0 ? (
                <div className="bg-white p-8 rounded-4xl border border-dashed border-slate-300 text-center shadow-2xs select-none">
                  <p className="text-slate-400 font-medium text-sm"><span>O cardápio está vazio.</span></p>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
                  {categoriasDisponiveis.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategoriaAtiva(cat);
                        setSubcategoriaAtiva(null);
                      }}
                      className="flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-3xl bg-white border border-slate-200/80 shadow-2xs hover:shadow-md hover:border-slate-300 hover:-translate-y-0.5 active:scale-[0.97] transition-all group cursor-pointer"
                    >
                      <div className="w-11 h-11 sm:w-12 sm:h-12 bg-slate-50 rounded-2xl border border-slate-200/80 shadow-2xs flex items-center justify-center mb-2.5 text-slate-500 group-hover:text-slate-700 group-hover:scale-105 transition-all duration-200">
                        <IconeCategoria nomeCategoria={cat} categorias={categorias} size={22} />
                      </div>
                      <span className="text-[11px] font-medium text-slate-700 uppercase tracking-tight text-center leading-tight line-clamp-2 select-none">
                        <span>{cat}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section className="space-y-4 animate-in fade-in duration-300">
              <div className="flex items-center justify-between gap-2 px-1 mb-3">
                <h3 className="text-base sm:text-lg font-semibold text-slate-800 tracking-tight flex items-center gap-2.5 uppercase select-none min-w-0 flex-1">
                  <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-white border border-slate-200/80 shadow-2xs flex items-center justify-center text-slate-500 shrink-0">
                    <IconeCategoria nomeCategoria={categoriaAtiva} categorias={categorias} size={18} />
                  </span>
                  <span className="truncate">{categoriaAtiva}</span>
                </h3>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {subcategoriasDisponiveis.length > 0 && (
                    <MenuSimplesDropdown
                      opcoes={[
                        { chave: '__TODOS__', label: 'Todos' },
                        ...subcategoriasDisponiveis.map((sub) => ({ chave: sub, label: sub }))
                      ]}
                      valor={subcategoriaAtiva ?? '__TODOS__'}
                      onChange={(val) => setSubcategoriaAtiva(val === '__TODOS__' ? null : val)}
                      tituloMenu="Filtrar tamanho / variação"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCategoriaAtiva(null);
                      setSubcategoriaAtiva(null);
                    }}
                    className="h-8 px-3 sm:px-3.5 rounded-full bg-white border border-slate-200/90 hover:bg-slate-50 hover:text-slate-800 text-xs font-medium text-slate-600 inline-flex items-center gap-1 shadow-2xs active:scale-95 transition-all cursor-pointer shrink-0"
                  >
                    <LucideIcons.ArrowLeft size={13} strokeWidth={2} />
                    <span>Voltar</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
                {produtosExibidosMenu.length === 0 ? (
                   <p className="col-span-full text-center text-[11px] uppercase tracking-widest font-medium text-slate-400 py-10 bg-white rounded-4xl border border-slate-200 border-dashed select-none"><span>Nenhum produto nesta variação.</span></p>
                ) : (
                  produtosExibidosMenu.map((produto) => renderizarCardProduto(produto))
                )}
              </div>
            </section>
          )}
        </div>

        {/* LADO DIREITO: RESUMO DA CONTA */}
        <div className="w-full order-1 lg:order-2 lg:sticky lg:top-24 space-y-4">
          {/* BARRA SUPERIOR DA COMANDA ATIVA + BOTÃO QUADRADO "COMANDA" + TROCAR */}
          <div className="flex items-center gap-2">
            {/* Identificação da Visão Geral ou da Comanda Ativa */}
            {modoVisaoGeralAtivo ? (
              <div className="flex-1 min-w-0 h-13 rounded-2xl bg-linear-to-b from-white to-slate-50/80 border border-slate-200/90 ring-1 ring-white/80 shadow-xs px-3.5 flex items-center gap-2.5 transition-all">
                <div className="w-7 h-7 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                  <LucideIcons.Users size={15} strokeWidth={2.2} />
                </div>
                <span className="font-sans text-slate-800 uppercase tracking-wide text-xs font-bold truncate">
                  Todas
                </span>
              </div>
            ) : (
              <div className="flex-1 min-w-0 h-13 rounded-2xl bg-linear-to-b from-white to-slate-50/80 border border-slate-200/90 ring-1 ring-white/80 shadow-xs pl-3.5 pr-2 flex items-center justify-between gap-2 transition-all">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {subcomandaAtiva.numeroComanda ? (
                    <span className="px-2.5 py-1 rounded-xl bg-slate-900 text-white text-xs font-bold tabular-nums shrink-0 shadow-2xs">
                      #{subcomandaAtiva.numeroComanda}
                    </span>
                  ) : (
                    <LucideIcons.User size={17} strokeWidth={2.2} className="text-emerald-700 shrink-0" />
                  )}

                  {subcomandaAtiva.numeroComanda ? (
                    <span className="font-sans text-slate-800 uppercase tracking-wide text-xs font-bold truncate">
                      {nomeCliente || 'Sem nome'}
                    </span>
                  ) : (
                    <input
                      type="text"
                      placeholder="Nome do Cliente"
                      value={nomeCliente}
                      onChange={(e) => {
                        const novoNome = e.target.value;
                        setSubcomandas((prev) =>
                          prev.map((s) =>
                            s.id === subcomandaAtiva.id ? { ...s, nomeCliente: novoNome } : s
                          )
                        );
                      }}
                      className="w-full min-w-0 bg-transparent outline-none font-sans font-medium text-slate-800 uppercase tracking-wide text-xs"
                    />
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => abrirModalEditarSubcomanda(subcomandaAtiva)}
                  title="Editar identificação da comanda"
                  aria-label="Editar comanda"
                  className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <LucideIcons.Pencil size={13} strokeWidth={2} />
                </button>
              </div>
            )}

            {/* Botão Quadrado Compacto: Comanda (apenas ícone + contador) */}
            <button
              type="button"
              onClick={() => {
                setComandaListaExpandidaId(subcomandaAtiva.id);
                setBuscaListaComandas('');
                setModalListaComandasAberto(true);
              }}
              title="Ver comandas desta mesa"
              aria-label="Gerenciar comandas da mesa"
              className="relative w-13 h-13 rounded-2xl bg-linear-to-b from-white to-slate-50 hover:from-emerald-50 hover:to-emerald-100/70 border border-slate-200/90 hover:border-emerald-300 ring-1 ring-white/80 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-95 transition-all duration-200 flex items-center justify-center shrink-0 cursor-pointer group"
            >
              <LucideIcons.ReceiptText
                size={19}
                strokeWidth={2}
                className="text-emerald-700 group-hover:scale-105 transition-transform"
              />
              <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-slate-900 text-white text-[10px] font-bold tabular-nums border-2 border-slate-50 flex items-center justify-center shadow-xs">
                {subcomandas.length}
              </span>
              {temProntoPendenteComanda && (
                <span className="absolute top-1 left-1 w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              )}
            </button>

            {/* Botão Quadrado Compacto: Trocar Guarda-Sol */}
            {(mesaAtual?.status === 'ocupada' || itensPedidos.length > 0 || infoLocal.isAvulsa) && (
              <button
                type="button"
                onClick={() => setModalTransferirAberto(true)}
                title={
                  infoLocal.isAvulsa
                    ? 'Vincular esta comanda a um Guarda-Sol'
                    : 'Trocar de Guarda-Sol / Transferir Mesa'
                }
                aria-label="Trocar de Guarda-Sol"
                className="w-13 h-13 rounded-2xl bg-linear-to-b from-white to-slate-50 hover:from-slate-50 hover:to-slate-100 border border-slate-200/90 hover:border-slate-300 ring-1 ring-white/80 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-95 transition-all duration-200 flex flex-col items-center justify-center gap-0.5 shrink-0 cursor-pointer group"
              >
                <LucideIcons.ArrowLeftRight
                  size={15}
                  strokeWidth={2}
                  className="text-slate-600 group-hover:text-emerald-700 transition-colors"
                />
                <span className="text-[9px] font-bold uppercase tracking-tight text-slate-600 leading-none">
                  {infoLocal.isAvulsa ? 'Mesa' : 'Trocar'}
                </span>
              </button>
            )}
          </div>

          <section>
            <div
              role="button"
              tabIndex={0}
              onClick={() => setMostrarItens(!mostrarItens)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setMostrarItens(!mostrarItens);
                }
              }}
              aria-expanded={mostrarItens}
              className="w-full relative overflow-hidden rounded-4xl bg-linear-to-br from-emerald-900 to-emerald-950 border border-emerald-800/60 shadow-lg shadow-emerald-950/15 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] transition-all duration-300 p-5 sm:p-6 text-left group cursor-pointer"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-8 top-0 h-px bg-linear-to-r from-transparent via-emerald-300/40 to-transparent"
              />
              <div
                aria-hidden="true"
                className="absolute -right-16 -top-16 w-48 h-48 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none"
              />
              <div
                aria-hidden="true"
                className="absolute -left-12 -bottom-16 w-40 h-40 rounded-full bg-teal-400/10 blur-2xl pointer-events-none"
              />
              <div className="flex justify-between items-start relative z-10 select-none">
                <div className="min-w-0 pr-2">
                  <h2 className="text-emerald-200/85 text-[10px] font-medium uppercase tracking-[0.2em] mb-1.5 truncate">
                    <span>
                      {modoVisaoGeralAtivo
                        ? `Total da Mesa (${subcomandas.length} Comandas)`
                        : subcomandaAtiva.numeroComanda
                          ? `Total Comanda #${subcomandaAtiva.numeroComanda}${
                              nomeCliente ? ` • ${nomeCliente}` : ''
                            }`
                          : 'Total da Mesa'}
                    </span>
                  </h2>
                  <p className="text-3xl sm:text-4xl font-semibold tracking-tight text-white tabular-nums leading-none">
                    <span>
                      {formatarMoeda(modoVisaoGeralAtivo ? valorTotalGeralMesa : valorTotalMenu)}
                    </span>
                  </p>
                </div>
                <div
                  className={`w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center transition-transform duration-300 ease-out text-emerald-100 shrink-0 ${
                    mostrarItens ? 'rotate-180' : ''
                  }`}
                >
                  <LucideIcons.ChevronDown size={18} strokeWidth={2} />
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 relative z-10 select-none">
                <div className="inline-flex items-center gap-2 text-emerald-100 text-[10px] font-medium uppercase tracking-widest bg-emerald-500/20 border border-emerald-400/20 px-3 py-1.5 rounded-full">
                  <span className="flex h-2 w-2 rounded-full bg-emerald-300 animate-pulse"></span>
                  <span>
                    {modoVisaoGeralAtivo
                      ? `${quantidadeTotalItensMesa} ${
                          quantidadeTotalItensMesa === 1 ? 'Item na Mesa' : 'Itens na Mesa'
                        }`
                      : `${quantidadeTotalItens} ${
                          quantidadeTotalItens === 1 ? 'Item Adicionado' : 'Itens Adicionados'
                        }`}
                  </span>
                </div>
                {subcomandas.length > 1 && !modoVisaoGeralAtivo && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setVisaoGeralMesa(true);
                    }}
                    className="text-[10px] font-semibold text-emerald-100 hover:text-white bg-white/12 hover:bg-white/20 border border-white/20 px-2.5 py-1.5 rounded-full tabular-nums transition-colors cursor-pointer"
                  >
                    Total da Mesa: {formatarMoeda(valorTotalGeralMesa)}
                  </button>
                )}
              </div>
            </div>

            <div
              className={`grid transition-all duration-300 ease-out ${
                mostrarItens
                  ? 'grid-rows-[1fr] opacity-100 translate-y-0 mt-3'
                  : 'grid-rows-[0fr] opacity-0 -translate-y-1 mt-0 pointer-events-none'
              }`}
            >
              <div className="overflow-hidden">
                <div className="bg-white rounded-4xl border border-slate-200/80 p-2.5 shadow-sm lg:max-h-[50vh] lg:overflow-y-auto scrollbar-hide">
                  {itensListaExibicao.length === 0 ? (
                    <p className="text-center py-8 text-slate-400 text-[11px] font-medium uppercase tracking-widest select-none">
                      <span>Nenhum item nesta comanda.</span>
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {itensListaExibicao.map((item) => {
                        const itemCatNome = extrairNomeCategoria(item.produto.categoria);
                        const produtoCatalogo = cardapioAtivo.find(
                          (p) => p.id === item.produto.id
                        );
                        const tamanhoItem = (
                          item.produto.subcategoria ||
                          produtoCatalogo?.subcategoria ||
                          ''
                        ).trim();
                        const cmdIdItem = item.comandaId || COMANDA_ID_PADRAO;
                        const subItem = subcomandas.find((s) => s.id === cmdIdItem);
                        const etiquetaComandaItem = subItem?.numeroComanda
                          ? `#${subItem.numeroComanda} ${subItem.nomeCliente || ''}`.trim()
                          : subItem?.nomeCliente || item.nomeClienteComanda || 'Principal';

                        return (
                          <div
                            key={item.id}
                            className="flex flex-col p-2 bg-slate-50 rounded-3xl border border-slate-100 relative overflow-hidden"
                          >
                            <div className="flex items-start gap-3">
                              <div className="shrink-0">
                                {item.produto.imagem_url ? (
                                  <img
                                    src={item.produto.imagem_url}
                                    alt={item.produto.nome}
                                    className="w-14 h-14 rounded-2xl object-cover border border-slate-200/80 shadow-2xs"
                                  />
                                ) : (
                                  <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200/80 flex items-center justify-center text-slate-400 shadow-2xs">
                                    <IconeCategoria
                                      nomeCategoria={itemCatNome}
                                      categorias={categorias}
                                      size={20}
                                    />
                                  </div>
                                )}
                              </div>

                              <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5 min-h-14">
                                <div className="flex items-start justify-between gap-2 w-full select-none">
                                  <div className="flex flex-col min-w-0">
                                    {modoVisaoGeralAtivo && (
                                      <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded-md self-start mb-1 truncate max-w-full">
                                        {etiquetaComandaItem}
                                      </span>
                                    )}
                                    <span className="font-medium text-slate-700 text-xs leading-tight uppercase truncate flex items-center gap-1.5">
                                      <span className="truncate">{item.produto.nome}</span>
                                      {item.origemPedido === 'qrcode' && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-sky-50 border border-sky-200/80 text-sky-700 text-xs font-semibold shrink-0">
                                          QR
                                        </span>
                                      )}
                                    </span>
                                    {item.observacao && (
                                      <span className="text-[9px] text-sky-600 font-medium uppercase tracking-wider bg-sky-50 border border-sky-100 px-2 py-0.5 rounded-md truncate max-w-full inline-block mt-1 self-start">
                                        <span>OBS: {item.observacao}</span>
                                      </span>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setItemEditandoObs(item);
                                      setTextoObs(item.observacao || '');
                                    }}
                                    aria-label="Adicionar observação"
                                    className="w-6 h-6 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400 hover:text-sky-600 hover:border-sky-200 hover:bg-sky-50 transition-colors active:scale-90 shrink-0 cursor-pointer"
                                  >
                                    <LucideIcons.MessageSquarePlus size={12} strokeWidth={2} />
                                  </button>
                                </div>

                                <div className="flex items-center justify-between gap-2 w-full mt-1.5 select-none">
                                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                    <span className="text-xs text-slate-400 font-medium tabular-nums">
                                      <span>{formatarMoeda(item.produto.preco)}</span>
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200/80 text-[9px] font-medium uppercase tracking-wider text-slate-400 truncate max-w-24">
                                      <span>{tamanhoItem || 'UNID.'}</span>
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1.5 bg-white p-1 rounded-full border border-slate-200/90 shadow-2xs shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        manipularProduto(item.produto, 'menos', cmdIdItem)
                                      }
                                      aria-label="Diminuir quantidade"
                                      className="w-6 h-6 flex items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-rose-50 hover:text-rose-500 active:scale-95 transition-all cursor-pointer"
                                    >
                                      <LucideIcons.Minus size={12} strokeWidth={2} />
                                    </button>
                                    <span className="font-medium text-slate-700 text-xs w-5 text-center tabular-nums">
                                      <span>{item.quantidade}</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        manipularProduto(item.produto, 'mais', cmdIdItem)
                                      }
                                      aria-label="Aumentar quantidade"
                                      className="w-6 h-6 flex items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 active:scale-95 transition-all cursor-pointer"
                                    >
                                      <LucideIcons.Plus size={12} strokeWidth={2} />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {item.statusCozinha === 'pronto' && (
                              <button
                                type="button"
                                onClick={() => marcarComoEntregue(item.produto.id, cmdIdItem)}
                                className="mt-2.5 w-full bg-emerald-700 hover:bg-emerald-800 text-white py-2 rounded-3xl text-[10px] font-medium uppercase tracking-widest transition-all flex items-center justify-center gap-2 select-none shadow-xs cursor-pointer"
                              >
                                <LucideIcons.BellRing
                                  size={13}
                                  strokeWidth={2}
                                  className="animate-bounce"
                                />
                                <span>Entregar na Mesa</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* BARRA FIXA INFERIOR */}
      <div className="fixed bottom-0 left-0 right-0 md:left-18 px-4 md:px-8 pt-3 pb-safe-4 z-40 bg-white/95 backdrop-blur-xl border-t border-slate-200/80 shadow-lg shadow-slate-900/5 select-none">
        <div className="flex items-center gap-3 sm:gap-4 max-w-6xl mx-auto">
          <button
            type="button"
            onClick={() => {
              if (modoVisaoGeralAtivo) {
                setComandaListaExpandidaId(subcomandaAtiva.id);
                setBuscaListaComandas('');
                setModalListaComandasAberto(true);
                dispararToast('Escolha qual comanda deseja fechar', 'alerta');
                return;
              }
              abrirModalFechamento();
            }}
            className="flex-1 bg-white text-rose-600 border border-rose-200 hover:bg-rose-50 hover:border-rose-300 h-11 rounded-2xl font-semibold text-xs uppercase tracking-wider active:scale-95 transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <LucideIcons.Receipt size={16} strokeWidth={2} />
            <span>
              {modoVisaoGeralAtivo
                ? 'Fechar Comanda'
                : subcomandaAtiva.numeroComanda
                  ? `Fechar #${subcomandaAtiva.numeroComanda}`
                  : 'Fechar Conta'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleConfirmarPedido}
            className="flex-1 bg-teal-800 hover:bg-teal-900 text-white h-11 rounded-2xl font-semibold text-xs uppercase tracking-wider shadow-lg shadow-teal-700/20 px-4 py-2 flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer"
          >
            <LucideIcons.Save size={16} strokeWidth={2} />
            <span>{statusSalvo ? 'Salvo!' : 'Salvar'}</span>
            {temAlteracoesPendentes && !statusSalvo && (
              <span
                aria-label="Alterações pendentes"
                className="w-2 h-2 rounded-full bg-amber-300 animate-pulse shrink-0"
              />
            )}
          </button>
        </div>
      </div>

      {/* MODAL: OBSERVAÇÃO */}
      {itemEditandoObs && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-3.5 sm:p-5 bg-slate-900/40 backdrop-blur-md animate-in fade-in duration-200 select-none">
          <div className="absolute inset-0" onClick={() => setItemEditandoObs(null)}></div>
          <div className="bg-white rounded-3xl p-4 sm:p-6 w-full max-w-[92vw] sm:max-w-md md:max-w-lg max-h-[84dvh] overflow-y-auto shadow-2xl border border-slate-100 flex flex-col relative z-50 animate-in zoom-in-95 duration-200 font-sans">
            <h3 className="text-[15px] font-semibold text-slate-800 mb-1 tracking-tight">
              {(() => {
                const prodCatalogo = cardapioAtivo.find((p) => p.id === itemEditandoObs.produto.id);
                const setor = resolverSetorProduto(prodCatalogo || itemEditandoObs.produto, categorias);
                return setor === 'bar' ? 'Nota para o Bar' : 'Nota para a Cozinha';
              })()}
            </h3>
            <p className="text-[10px] font-semibold text-blue-600 uppercase tracking-widest mb-4 bg-blue-50 border border-blue-100 inline-block px-3 py-1 rounded-full truncate max-w-full">
              {itemEditandoObs.produto.nome}
            </p>
            <textarea
              autoFocus
              value={textoObs}
              onChange={(e) => setTextoObs(e.target.value)}
              placeholder="Ex: Sem cebola, gelo à parte..."
              className="w-full bg-slate-50 p-4 rounded-2xl border border-slate-200 outline-none focus:border-teal-500 focus:bg-white focus:ring-2 focus:ring-teal-100 resize-none h-32 text-slate-800 font-medium text-[13px] mb-5 transition-all"
            />
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setItemEditandoObs(null)}
                className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium h-11 rounded-xl text-xs active:scale-95 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={salvarObservacao}
                className="flex-[1.4] bg-slate-900 hover:bg-black text-white font-semibold h-11 rounded-xl shadow-md text-xs active:scale-95 transition-all"
              >
                Salvar Nota
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE FECHAMENTO DE CONTA & PAGAMENTO (ESTILO FINTECH / IFOOD 5D) */}
      {etapaModal > 0 && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-3 sm:p-5 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200 select-none">
          <div className="absolute inset-0" onClick={() => setEtapaModal(0)} />
          <div className="relative z-50 w-full max-w-[92vw] sm:max-w-lg md:max-w-xl max-h-[86dvh] rounded-3xl bg-slate-50 border border-slate-200/90 ring-1 ring-white/80 shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 font-sans">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 top-0 h-px bg-linear-to-r from-transparent via-white to-transparent"
            />

            {/* CABEÇALHO EM SUPERFÍCIE BRANCA SEM QUEBRA DE LINHA */}
            <div className="bg-white border-b border-slate-200/80 px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2.5 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-linear-to-b from-emerald-50 to-emerald-100/80 border border-emerald-200/80 text-emerald-700 shadow-2xs flex items-center justify-center shrink-0">
                  {etapaModal === 1 ? (
                    <LucideIcons.Receipt size={18} strokeWidth={2} />
                  ) : (
                    <LucideIcons.CreditCard size={18} strokeWidth={2} />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight leading-tight whitespace-nowrap">
                    {etapaModal === 1 ? 'Fechar Comanda' : 'Pagamento'}
                  </h3>
                  <p className="text-[11px] font-medium text-slate-500 truncate mt-0.5">
                    {[
                      infoLocal.rotulo,
                      !infoLocal.isAvulsa && subcomandaAtiva.numeroComanda
                        ? `#${subcomandaAtiva.numeroComanda}`
                        : '',
                      nomeCliente.trim() ? nomeCliente.trim().toUpperCase() : ''
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleImprimirComanda}
                  className="h-8 px-3 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                  title="Imprimir Conta de Consumo"
                >
                  <LucideIcons.Printer size={13} strokeWidth={2} />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEtapaModal(0)}
                  aria-label="Fechar"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center transition-colors active:scale-90 cursor-pointer shrink-0"
                >
                  <LucideIcons.X size={15} strokeWidth={2} />
                </button>
              </div>
            </div>

            {/* CORPO COM CONTRASTE MODERNO (CARD HERO 5D + CARTÕES ELEVADOS) */}
            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3">
              {/* CARD HERO 5D: RESUMO DE VALOR */}
              <div className="relative overflow-hidden rounded-2xl bg-linear-to-br from-emerald-900 via-emerald-950 to-slate-950 text-white p-4 shadow-md shadow-emerald-950/15 border border-emerald-800/50">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-6 top-0 h-px bg-linear-to-r from-transparent via-emerald-300/40 to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full bg-radial from-emerald-400/20 to-transparent blur-2xl"
                />
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-emerald-200/80 block">
                      {etapaModal === 1 ? 'Total a Cobrar' : 'Total a Pagar'}
                    </span>
                    <span className="text-2xl sm:text-3xl font-bold tracking-tight text-white tabular-nums leading-tight block mt-0.5">
                      {formatarMoeda(totalCobrarFinal)}
                    </span>
                  </div>

                  {etapaModal === 1 ? (
                    <button
                      type="button"
                      onClick={() => setConsumoAberto((prev) => !prev)}
                      className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-emerald-50 text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
                    >
                      <LucideIcons.ShoppingBag size={13} />
                      <span>
                        {quantidadeTotalItens} {quantidadeTotalItens === 1 ? 'item' : 'itens'}
                      </span>
                      <LucideIcons.ChevronDown
                        size={14}
                        className={`transition-transform duration-300 ${
                          consumoAberto ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  ) : (
                    <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 text-emerald-200 flex items-center justify-center shrink-0">
                      <LucideIcons.Wallet size={18} strokeWidth={1.8} />
                    </div>
                  )}
                </div>

                {(taxaDigitada > 0 || descontoCalculado > 0) && (
                  <div className="relative z-10 mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                    <span className="px-2 py-0.5 rounded-md bg-white/10 text-emerald-100 tabular-nums">
                      Consumo: {formatarMoeda(valorTotalMenu)}
                    </span>
                    {taxaDigitada > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/25 text-sky-100 tabular-nums">
                        Guarda-Sol: +{formatarMoeda(taxaDigitada)}
                      </span>
                    )}
                    {descontoCalculado > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/25 text-emerald-100 tabular-nums">
                        Desconto: -{formatarMoeda(descontoCalculado)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* ETAPA 1: CONFERÊNCIA DE ITENS + TAXA + DESCONTO + DIVISÃO */}
              {etapaModal === 1 && (
                <>
                  {/* GAVETA EXPANSÍVEL DOS ITENS DA COMANDA */}
                  <div
                    className={`grid transition-all duration-300 ease-in-out ${
                      consumoAberto ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="bg-white rounded-2xl border border-slate-200/80 p-2.5 shadow-2xs space-y-1.5 max-h-44 overflow-y-auto">
                        {itensDaSubcomandaAtiva.length === 0 ? (
                          <p className="text-[11px] text-slate-400 text-center py-3">
                            Nenhum item lançado nesta comanda.
                          </p>
                        ) : (
                          itensDaSubcomandaAtiva.map((item) => {
                            const prodCat = cardapioAtivo.find((p) => p.id === item.produto.id);
                            const tamanhoModal = (
                              item.produto.subcategoria ||
                              prodCat?.subcategoria ||
                              ''
                            ).trim();

                            return (
                              <div
                                key={item.id}
                                className="bg-slate-50 rounded-xl px-2.5 py-2 border border-slate-100 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-5 h-5 rounded-md bg-white border border-slate-200/80 text-slate-700 font-semibold text-[10px] flex items-center justify-center shrink-0 tabular-nums">
                                    {item.quantidade}x
                                  </span>
                                  <span className="font-medium text-slate-700 truncate text-[11px] uppercase">
                                    {item.produto.nome}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded-full bg-white border border-slate-200/80 text-[9px] font-medium uppercase tracking-wider text-slate-400 shrink-0">
                                    {tamanhoModal || 'UNID.'}
                                  </span>
                                </div>
                                <span className="font-semibold text-slate-800 tabular-nums text-[11px] shrink-0">
                                  {formatarMoeda(item.produto.preco * item.quantidade)}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  {/* VALOR GUARDA-SOL E DESCONTO LADO A LADO NO DESKTOP */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {/* VALOR GUARDA-SOL */}
                    <div className="bg-white border border-slate-200/80 rounded-2xl p-3 shadow-2xs flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-200/80 flex items-center justify-center text-sky-600 shrink-0">
                          <LucideIcons.Umbrella size={15} strokeWidth={1.9} />
                        </div>
                        <span className="text-xs font-semibold text-slate-700 truncate">
                          Guarda-Sol
                        </span>
                      </div>

                      <div className="relative flex items-center w-24 shrink-0">
                        <span className="absolute left-2.5 text-[11px] font-semibold text-slate-400 pointer-events-none select-none">
                          R$
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={inputTaxa}
                          onChange={(e) => setInputTaxa(e.target.value.replace(/[^0-9.,]/g, ''))}
                          placeholder="0,00"
                          className="w-full bg-slate-50 focus:bg-white pl-7 pr-2.5 h-9 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 text-xs font-semibold text-slate-800 text-right transition-all tabular-nums outline-none"
                        />
                      </div>
                    </div>

                    {/* DESCONTO */}
                    <div className="bg-white border border-slate-200/80 rounded-2xl p-3 shadow-2xs flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-600 shrink-0">
                          <LucideIcons.Tag size={15} strokeWidth={1.9} />
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-slate-700 block leading-tight">
                            Desconto
                          </span>
                          {descontoCalculado > 0 && (
                            <span className="text-[10px] font-semibold text-emerald-600 tabular-nums">
                              -{formatarMoeda(descontoCalculado)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <div className="bg-slate-100 p-0.5 rounded-lg flex items-center border border-slate-200/70">
                          <button
                            type="button"
                            onClick={() => setTipoDesconto('fixo')}
                            className={`px-1.5 py-1 rounded-md text-[10px] font-semibold transition-all cursor-pointer ${
                              tipoDesconto === 'fixo'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            R$
                          </button>
                          <button
                            type="button"
                            onClick={() => setTipoDesconto('porcentagem')}
                            className={`px-1.5 py-1 rounded-md text-[10px] font-semibold transition-all cursor-pointer ${
                              tipoDesconto === 'porcentagem'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500 hover:text-slate-700'
                            }`}
                          >
                            %
                          </button>
                        </div>

                        <div className="relative flex items-center w-20">
                          <span className="absolute left-2 text-[11px] font-semibold text-slate-400 pointer-events-none select-none">
                            {tipoDesconto === 'fixo' ? 'R$' : '%'}
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={inputDesconto}
                            onChange={(e) => setInputDesconto(e.target.value.replace(/[^0-9.,]/g, ''))}
                            placeholder={tipoDesconto === 'fixo' ? '0,00' : '0'}
                            className="w-full bg-slate-50 focus:bg-white pl-6 pr-2 h-9 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 text-xs font-semibold text-slate-800 text-right transition-all tabular-nums outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* DIVISÃO POR PESSOA */}
                  <div className="bg-white border border-slate-200/80 rounded-2xl p-3 shadow-2xs space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        <LucideIcons.Users size={15} className="text-emerald-600 shrink-0" />
                        <span>Dividir conta</span>
                      </div>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((qtd) => (
                          <button
                            key={qtd}
                            type="button"
                            onClick={() => setDivisaoPessoas(qtd)}
                            className={`w-7 h-7 rounded-lg text-[11px] font-semibold tabular-nums transition-all cursor-pointer ${
                              divisaoPessoas === qtd
                                ? 'bg-slate-900 text-white shadow-2xs'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                            }`}
                          >
                            {qtd}x
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setDivisaoPessoas((atual) => (atual >= 12 ? 1 : atual + 1))}
                          title="Aumentar número de pessoas"
                          className={`px-2 h-7 rounded-lg text-[11px] font-semibold tabular-nums transition-all cursor-pointer ${
                            divisaoPessoas > 5
                              ? 'bg-slate-900 text-white shadow-2xs'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                          }`}
                        >
                          {divisaoPessoas > 5 ? `${divisaoPessoas}x` : '+'}
                        </button>
                      </div>
                    </div>

                    {divisaoPessoas > 1 && totalCobrarFinal > 0 && (
                      <div className="bg-emerald-50/80 border border-emerald-200/70 rounded-xl px-3 py-1.5 flex items-center justify-between text-xs">
                        <span className="text-emerald-800 font-medium">
                          Por pessoa ({divisaoPessoas}x)
                        </span>
                        <span className="font-bold text-emerald-800 tabular-nums">
                          {formatarMoeda(totalCobrarFinal / divisaoPessoas)}
                        </span>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* ETAPA 2: BAIXA DE PAGAMENTO */}
              {etapaModal === 2 && (
                <>
                  {/* VALOR DO LANÇAMENTO */}
                  <div className="bg-white border border-slate-200/80 rounded-2xl p-3 shadow-2xs flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-800 block leading-tight">
                        Valor do Lançamento
                      </span>
                      {faltaPagar > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <button
                            type="button"
                            onClick={() => setValorDigitado(faltaPagar.toFixed(2))}
                            className="text-[10px] font-semibold text-emerald-700 hover:text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md cursor-pointer transition-colors"
                          >
                            Restante ({formatarMoeda(faltaPagar)})
                          </button>
                          {divisaoPessoas > 1 && totalCobrarFinal > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setValorDigitado(
                                  Math.min(faltaPagar, totalCobrarFinal / divisaoPessoas).toFixed(2)
                                )
                              }
                              className="text-[10px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md hover:bg-slate-200 cursor-pointer transition-colors"
                            >
                              1 cota ({formatarMoeda(totalCobrarFinal / divisaoPessoas)})
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="relative flex items-center w-32 shrink-0">
                      <span className="absolute left-2.5 text-[11px] font-semibold text-slate-400 pointer-events-none select-none">
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={valorDigitado}
                        onChange={(e) => setValorDigitado(e.target.value.replace(/[^0-9.,]/g, ''))}
                        placeholder={faltaPagar > 0 ? faltaPagar.toFixed(2) : '0,00'}
                        className="w-full bg-slate-50 focus:bg-white pl-7 pr-2.5 h-9 rounded-xl border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 text-xs font-semibold text-slate-800 text-right transition-all tabular-nums outline-none"
                      />
                    </div>
                  </div>

                  {/* MÉTODOS DE PAGAMENTO 5D (LIMPOS, SEM SUBTÍTULOS REDUNDANTES) */}
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          metodo: 'PIX' as MetodoPagamento,
                          Icone: LucideIcons.QrCode,
                          cor: 'bg-teal-50 border-teal-200/80 text-teal-600'
                        },
                        {
                          metodo: 'Crédito' as MetodoPagamento,
                          Icone: LucideIcons.CreditCard,
                          cor: 'bg-indigo-50 border-indigo-200/80 text-indigo-600'
                        },
                        {
                          metodo: 'Débito' as MetodoPagamento,
                          Icone: LucideIcons.CreditCard,
                          cor: 'bg-sky-50 border-sky-200/80 text-sky-600'
                        },
                        {
                          metodo: 'Dinheiro' as MetodoPagamento,
                          Icone: LucideIcons.Banknote,
                          cor: 'bg-emerald-50 border-emerald-200/80 text-emerald-600'
                        }
                      ] as const
                    ).map(({ metodo, Icone, cor }) => (
                      <button
                        key={metodo}
                        type="button"
                        onClick={() => handleAdicionarPagamento(metodo)}
                        className="h-13 px-3 rounded-2xl bg-linear-to-b from-white to-slate-50 hover:from-emerald-50/40 hover:to-white border border-slate-200/90 hover:border-emerald-400 ring-1 ring-white/80 shadow-xs hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-95 transition-all duration-200 flex items-center gap-3 text-left cursor-pointer group"
                      >
                        <div
                          className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${cor}`}
                        >
                          <Icone size={16} strokeWidth={2} />
                        </div>
                        <span className="text-xs font-bold text-slate-800">{metodo}</span>
                      </button>
                    ))}
                  </div>

                  {/* LISTA DE PAGAMENTOS LANÇADOS */}
                  {pagamentosLancados.length > 0 && (
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-2.5 shadow-2xs space-y-1.5 max-h-32 overflow-y-auto">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1 block">
                        Pagamentos ({pagamentosLancados.length})
                      </span>
                      {pagamentosLancados.map((pag, idx) => (
                        <div
                          key={idx}
                          className="bg-slate-50 rounded-xl px-3 py-2 border border-slate-100 flex items-center justify-between"
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                            <LucideIcons.CheckCircle2 size={15} strokeWidth={2} className="text-emerald-600" />
                            <span>{pag.metodo}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-900 tabular-nums">
                              {formatarMoeda(pag.valor)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoverPagamento(idx)}
                              className="w-6 h-6 rounded-md hover:bg-rose-50 text-slate-400 hover:text-rose-500 flex items-center justify-center transition-colors active:scale-90 cursor-pointer"
                              title="Remover pagamento"
                            >
                              <LucideIcons.Trash2 size={13} strokeWidth={2} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* STATUS DO LANÇAMENTO */}
                  {faltaPagar > 0 ? (
                    <div className="bg-amber-50 border border-amber-200/80 rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-amber-800 text-xs font-semibold">
                        <LucideIcons.Clock size={15} strokeWidth={2} />
                        <span>Falta Receber</span>
                      </div>
                      <span className="text-amber-900 font-bold text-sm tabular-nums">
                        {formatarMoeda(faltaPagar)}
                      </span>
                    </div>
                  ) : troco > 0 ? (
                    <div className="bg-rose-50 border border-rose-200 rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-rose-700 text-xs font-semibold">
                        <LucideIcons.AlertCircle size={15} strokeWidth={2} />
                        <span>Valor Acima do Total</span>
                      </div>
                      <span className="text-rose-700 font-bold text-sm tabular-nums">
                        +{formatarMoeda(troco)}
                      </span>
                    </div>
                  ) : (
                    <div className="bg-emerald-50 border border-emerald-200/80 rounded-2xl px-3.5 py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold">
                        <LucideIcons.CheckCircle2 size={16} strokeWidth={2.2} />
                        <span>Valor Lançado</span>
                      </div>
                      <span className="text-emerald-800 font-bold text-sm tabular-nums">
                        {formatarMoeda(totalJaPago)}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* RODAPÉ FIXO DO MODAL EM SUPERFÍCIE BRANCA */}
            <div className="bg-white border-t border-slate-200/80 px-4 sm:px-5 py-3.5 flex gap-2.5 shrink-0">
              {etapaModal === 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setEtapaModal(0)}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold h-11 rounded-2xl text-xs active:scale-95 transition-all cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={avancaParaPagamento}
                    className="flex-[1.5] bg-linear-to-b from-emerald-700 to-emerald-900 hover:from-emerald-600 hover:to-emerald-800 text-white font-semibold h-11 rounded-2xl shadow-md shadow-emerald-900/20 text-xs hover:-translate-y-0.5 active:translate-y-0 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Ir para Pagamento</span>
                    <LucideIcons.ArrowRight size={14} strokeWidth={2.2} />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setEtapaModal(1)}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold h-11 rounded-2xl text-xs active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LucideIcons.ArrowLeft size={14} strokeWidth={2} />
                    <span>Ajustes</span>
                  </button>
                  <button
                    type="button"
                    onClick={concluirMesaFinal}
                    className="flex-[1.5] bg-linear-to-b from-slate-800 to-slate-950 hover:from-slate-700 hover:to-slate-900 text-white font-semibold h-11 rounded-2xl shadow-md shadow-slate-900/20 text-xs hover:-translate-y-0.5 active:translate-y-0 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LucideIcons.CheckCircle2 size={15} strokeWidth={2} />
                    <span>{subcomandas.length > 1 ? 'Encerrar Comanda' : 'Encerrar Conta'}</span>
                  </button>
                </>
              )}
            </div>

            {/* POPUP DE ALERTA DE DIVERGÊNCIA DE VALOR (MENOR OU MAIOR QUE O TOTAL A PAGAR) */}
            {alertaValor && (
              <div className="absolute inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
                <div className="bg-white rounded-3xl p-5 w-full max-w-xs border border-slate-100 shadow-2xl text-center space-y-3.5 animate-in zoom-in-95 duration-150">
                  <div
                    className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center border ${
                      alertaValor.tipo === 'menor'
                        ? 'bg-amber-50 border-amber-200 text-amber-600'
                        : 'bg-rose-50 border-rose-200 text-rose-600'
                    }`}
                  >
                    <LucideIcons.AlertTriangle size={22} strokeWidth={2} />
                  </div>

                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-slate-800 tracking-tight">
                      {alertaValor.tipo === 'menor'
                        ? 'Valor menor que o total'
                        : 'Valor maior que o total'}
                    </h4>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      O valor lançado (
                      <strong className="text-slate-700 tabular-nums">
                        {formatarMoeda(alertaValor.lancado)}
                      </strong>
                      ) é{' '}
                      <strong
                        className={
                          alertaValor.tipo === 'menor' ? 'text-amber-700' : 'text-rose-600'
                        }
                      >
                        {alertaValor.tipo === 'menor' ? 'menor' : 'maior'}
                      </strong>{' '}
                      que o valor total a pagar (
                      <strong className="text-slate-800 tabular-nums">
                        {formatarMoeda(alertaValor.total)}
                      </strong>
                      ). Ajuste os pagamentos antes de encerrar a mesa.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAlertaValor(null)}
                    className="w-full h-10 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-semibold transition-all active:scale-95 cursor-pointer"
                  >
                    Entendi, ajustar valor
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: TROCAR GUARDA-SOL / TRANSFERIR MESA */}
      {modalTransferirAberto && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-3 sm:p-5 bg-slate-900/40 backdrop-blur-md animate-in fade-in duration-200 select-none">
          <div
            className="absolute inset-0"
            onClick={() => !transferindoMesa && setModalTransferirAberto(false)}
          />
          <div className="bg-white rounded-3xl p-4 sm:p-6 w-full max-w-[92vw] sm:max-w-md md:max-w-lg shadow-2xl border border-slate-100 relative z-50 flex flex-col max-h-[82dvh] animate-in zoom-in-95 duration-200 font-sans">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                  <LucideIcons.ArrowLeftRight size={17} strokeWidth={2} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-800">
                    {infoLocal.isAvulsa ? 'Vincular a um Guarda-Sol' : 'Trocar Guarda-Sol'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Mover {infoLocal.rotulo} para um guarda-sol livre
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={transferindoMesa}
                onClick={() => setModalTransferirAberto(false)}
                className="w-8 h-8 rounded-full bg-slate-50 hover:bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center transition-colors cursor-pointer"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            {mesasLivres.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <p className="text-xs font-medium text-slate-500">
                  Não há guarda-sóis livres no momento.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 overflow-y-auto py-1 pr-0.5">
                {mesasLivres.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={transferindoMesa}
                    onClick={() => handleTransferirParaMesa(m.numero)}
                    className="aspect-square rounded-2xl bg-slate-50 hover:bg-emerald-800 hover:text-white border border-slate-200/90 hover:border-emerald-800 text-slate-700 flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <span className="text-base font-bold tabular-nums leading-none">
                      {String(m.numero).padStart(2, '0')}
                    </span>
                    <span className="text-[9px] uppercase tracking-wider opacity-70">
                      Livre
                    </span>
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              disabled={transferindoMesa}
              onClick={() => setModalTransferirAberto(false)}
              className="mt-4 w-full h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-medium transition-all cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* MODAL: LISTA E GERENCIAMENTO DE COMANDAS DA MESA (CENTRALIZADO E RESPONSIVO) */}
      {modalListaComandasAberto && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-3 sm:p-5 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200 select-none">
          <div
            className="absolute inset-0"
            onClick={() => setModalListaComandasAberto(false)}
          />
          <div className="relative z-10 w-full max-w-[92vw] sm:max-w-lg md:max-w-xl max-h-[85dvh] rounded-3xl bg-white border border-slate-200/90 ring-1 ring-white/80 shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 font-sans">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 top-0 h-px bg-linear-to-r from-transparent via-white to-transparent"
            />

            {/* Cabeçalho Limpo Sem Truncamento */}
            <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-linear-to-b from-emerald-50 to-emerald-100/80 border border-emerald-200/80 text-emerald-700 shadow-2xs flex items-center justify-center shrink-0">
                  <LucideIcons.ReceiptText size={18} strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight leading-tight">
                    Comandas da Mesa
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {infoLocal.rotulo} • {subcomandas.length}{' '}
                    {subcomandas.length === 1 ? 'comanda aberta' : 'comandas abertas'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setModalListaComandasAberto(false)}
                aria-label="Fechar"
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <LucideIcons.X size={16} />
              </button>
            </div>

            {/* Sub-barra: Total Geral da Mesa + Botão Nova Comanda */}
            <div className="px-4 sm:px-5 py-2.5 bg-slate-50/90 border-b border-slate-100 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                {subcomandas.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setVisaoGeralMesa(true);
                      setModalListaComandasAberto(false);
                    }}
                    className={`h-9 px-3 rounded-2xl border text-left inline-flex items-center gap-2 transition-all cursor-pointer min-w-0 ${
                      modoVisaoGeralAtivo
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900 ring-1 ring-emerald-200'
                        : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                      Total
                    </span>
                    <span className="text-xs font-bold tabular-nums text-emerald-800 truncate">
                      {formatarMoeda(valorTotalGeralMesa)}
                    </span>
                  </button>
                ) : (
                  <div className="px-3 py-1.5 rounded-2xl bg-white border border-slate-200/80 inline-flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Total
                    </span>
                    <span className="text-xs font-bold tabular-nums text-slate-900">
                      {formatarMoeda(valorTotalGeralMesa)}
                    </span>
                  </div>
                )}

                {!infoLocal.isAvulsa && (
                  <button
                    type="button"
                    onClick={abrirModalNovaSubcomanda}
                    className="h-9 px-3.5 rounded-full bg-linear-to-b from-slate-800 to-slate-950 hover:from-slate-700 hover:to-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm hover:-translate-y-0.5 active:translate-y-0 active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <LucideIcons.Plus size={14} strokeWidth={2.5} className="text-emerald-400" />
                    <span>Nova Comanda</span>
                  </button>
                )}
              </div>

              {subcomandas.length > 3 && (
                <div className="relative">
                  <LucideIcons.Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={buscaListaComandas}
                    onChange={(e) => setBuscaListaComandas(e.target.value)}
                    placeholder="Filtrar por nº da comanda ou nome..."
                    className="w-full h-9 pl-8 pr-8 rounded-xl bg-white border border-slate-200 focus:border-emerald-500 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition-colors"
                  />
                  {buscaListaComandas && (
                    <button
                      type="button"
                      onClick={() => setBuscaListaComandas('')}
                      aria-label="Limpar filtro"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <LucideIcons.X size={13} />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Lista de Comandas Individuais da Mesa */}
            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-2.5 bg-slate-50/70">
              {subcomandasFiltradasLista.length === 0 ? (
                <p className="text-center py-8 text-xs text-slate-400 font-medium">
                  Nenhuma comanda encontrada para &ldquo;{buscaListaComandas}&rdquo;.
                </p>
              ) : (
                subcomandasFiltradasLista.map((sub) => {
                  const itensSub = itensPedidos.filter(
                    (i) => (i.comandaId || COMANDA_ID_PADRAO) === sub.id
                  );
                  const qtdItensSub = itensSub.reduce((acc, i) => acc + i.quantidade, 0);
                  const totalSub = itensSub.reduce(
                    (acc, i) => acc + i.produto.preco * i.quantidade,
                    0
                  );
                  const temProntoSub = itensSub.some((i) => i.statusCozinha === 'pronto');
                  const isAtiva = !modoVisaoGeralAtivo && sub.id === subcomandaAtiva.id;
                  const isExpandida = comandaListaExpandidaId === sub.id;

                  return (
                    <div
                      key={sub.id}
                      className={`rounded-2xl border transition-all duration-200 overflow-hidden bg-white ${
                        isExpandida
                          ? 'border-emerald-300 shadow-md ring-1 ring-emerald-100'
                          : 'border-slate-200/90 shadow-2xs hover:border-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setComandaAtivaId(sub.id);
                          setVisaoGeralMesa(false);
                          setComandaListaExpandidaId((atual) => (atual === sub.id ? null : sub.id));
                        }}
                        className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            className={`px-2.5 py-1 rounded-xl text-xs font-bold tabular-nums shrink-0 ${
                              sub.numeroComanda
                                ? 'bg-slate-900 text-white'
                                : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                            }`}
                          >
                            {sub.numeroComanda ? `#${sub.numeroComanda}` : 'Mesa'}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-xs font-bold text-slate-900 uppercase truncate">
                                {sub.nomeCliente || 'Sem nome'}
                              </p>
                              {isAtiva && (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[9px] font-bold uppercase tracking-wider">
                                  Ativa
                                </span>
                              )}
                              {temProntoSub && (
                                <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[9px] font-bold uppercase tracking-wider animate-pulse">
                                  Pronto
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {qtdItensSub}{' '}
                              {qtdItensSub === 1 ? 'item lançado' : 'itens lançados'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-bold text-slate-900 tabular-nums">
                            {formatarMoeda(totalSub)}
                          </span>
                          <LucideIcons.ChevronDown
                            size={16}
                            className={`text-slate-400 transition-transform duration-200 ${
                              isExpandida ? 'rotate-180 text-emerald-700' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {/* Conteúdo Expandido da Comanda: Itens + Cupom + Fechamento Individual */}
                      <div
                        className={`grid transition-all duration-300 ease-out ${
                          isExpandida ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                        }`}
                      >
                        <div className="overflow-hidden">
                          <div className="px-3.5 pb-3.5 pt-2.5 border-t border-slate-100 space-y-3 bg-slate-50/50">
                            {/* Itens desta comanda */}
                            {itensSub.length === 0 ? (
                              <p className="text-[11px] text-slate-400 text-center py-2.5 bg-white rounded-xl border border-dashed border-slate-200">
                                Nenhum item lançado nesta comanda.
                              </p>
                            ) : (
                              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                                {itensSub.map((item) => (
                                  <div
                                    key={item.id}
                                    className="bg-white rounded-xl px-2.5 py-2 border border-slate-200/70 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 font-bold text-[10px] flex items-center justify-center shrink-0 tabular-nums">
                                        {item.quantidade}x
                                      </span>
                                      <div className="min-w-0">
                                        <p className="font-semibold text-slate-800 text-[11px] uppercase truncate">
                                          {item.produto.nome}
                                        </p>
                                        {item.observacao && (
                                          <p className="text-[9px] text-sky-600 uppercase truncate">
                                            OBS: {item.observacao}
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                      {item.statusCozinha === 'pronto' && (
                                        <button
                                          type="button"
                                          onClick={() => marcarComoEntregue(item.produto.id, sub.id)}
                                          className="px-2 py-0.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[9px] font-bold uppercase cursor-pointer"
                                        >
                                          Entregar
                                        </button>
                                      )}
                                      <span className="font-bold text-slate-800 tabular-nums text-[11px]">
                                        {formatarMoeda(item.produto.preco * item.quantidade)}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Ações individuais alinhadas sem quebra de texto */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setComandaAtivaId(sub.id);
                                  setVisaoGeralMesa(false);
                                  setModalListaComandasAberto(false);
                                }}
                                className="h-9 px-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-95 cursor-pointer"
                              >
                                <LucideIcons.ShoppingBag size={13} className="shrink-0" />
                                <span>{isAtiva ? 'Lançar' : 'Selecionar'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setCupomVisualSubcomanda(sub)}
                                className="h-9 px-2.5 rounded-xl bg-white hover:bg-teal-50 border border-slate-200 hover:border-teal-300 text-slate-700 hover:text-teal-800 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-95 cursor-pointer"
                              >
                                <LucideIcons.Printer size={13} className="shrink-0" />
                                <span>Cupom</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setModalListaComandasAberto(false);
                                  abrirModalFechamento(sub.id);
                                }}
                                className="h-9 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-95 cursor-pointer"
                              >
                                <LucideIcons.Receipt size={13} className="shrink-0" />
                                <span>Fechar</span>
                              </button>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => abrirModalEditarSubcomanda(sub)}
                                  title="Editar comanda"
                                  className="h-9 flex-1 px-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  <LucideIcons.Pencil size={12} className="shrink-0" />
                                  <span>Editar</span>
                                </button>

                                {subcomandas.length > 1 && itensSub.length === 0 && (
                                  <button
                                    type="button"
                                    onClick={() => void handleRemoverSubcomandaVazia(sub.id)}
                                    title="Remover comanda vazia"
                                    aria-label="Remover comanda vazia"
                                    className="w-9 h-9 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-rose-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                  >
                                    <LucideIcons.Trash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CUPOM NÃO FISCAL INDIVIDUAL DA COMANDA */}
      {cupomVisualSubcomanda && dadosCupomVisual && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200 font-sans select-none">
          <div
            className="absolute inset-0"
            onClick={() => setCupomVisualSubcomanda(null)}
          />
          <div className="bg-white rounded-3xl w-full max-w-[92vw] sm:max-w-md max-h-[85dvh] shadow-2xl border border-slate-200/80 relative z-10 animate-in zoom-in-95 duration-200 flex flex-col overflow-hidden">
            <div className="flex justify-between items-center px-5 py-3.5 border-b border-slate-100 shrink-0 bg-white">
              <div className="flex items-center gap-2">
                <LucideIcons.ReceiptText size={17} className="text-emerald-700" strokeWidth={1.8} />
                <span className="text-sm font-medium text-slate-900">
                  Cupom da Comanda
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCupomVisualSubcomanda(null)}
                className="w-8 h-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded-full text-slate-500 transition-colors cursor-pointer"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1 bg-slate-100/70">
              <div className="bg-stone-50 border border-slate-200/90 rounded-2xl p-4 shadow-xs font-mono text-xs text-slate-800 space-y-3">
                <div className="text-center space-y-0.5 pb-2.5 border-b border-dashed border-slate-300">
                  <p className="text-sm font-bold tracking-wide text-slate-900 uppercase font-sans">
                    {contexto.dadosEmpresa?.nome_exibicao ||
                      contexto.dadosEmpresa?.nome_fantasia ||
                      NOME_PADRAO_SISTEMA}
                  </p>
                  {contexto.dadosEmpresa?.documento && (
                    <p className="text-[11px] text-slate-500">
                      CNPJ/CPF: {contexto.dadosEmpresa.documento}
                    </p>
                  )}
                  {contexto.dadosEmpresa?.telefone && (
                    <p className="text-[11px] text-slate-500">
                      Tel: {contexto.dadosEmpresa.telefone}
                    </p>
                  )}
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500 pt-1 font-sans">
                    Conferência de Conta
                  </p>
                </div>

                <div className="space-y-1 text-[11px] pb-2.5 border-b border-dashed border-slate-300">
                  <div className="flex justify-between">
                    <span className="text-slate-500">MESA / GUARDA-SOL:</span>
                    <span className="font-bold text-slate-900">{infoLocal.rotulo}</span>
                  </div>
                  {cupomVisualSubcomanda.numeroComanda && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">COMANDA:</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        #{cupomVisualSubcomanda.numeroComanda}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">CLIENTE:</span>
                    <span className="font-medium text-slate-800 truncate max-w-44">
                      {(cupomVisualSubcomanda.nomeCliente || 'Consumidor').toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ATENDENTE:</span>
                    <span className="text-slate-800 truncate max-w-44">
                      {(contexto.garcomLogado?.nome || 'Equipe').toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">DATA / HORA:</span>
                    <span className="text-slate-800">{new Date().toLocaleString('pt-BR')}</span>
                  </div>
                </div>

                <div className="space-y-2 pb-2.5 border-b border-dashed border-slate-300">
                  <div className="flex justify-between text-[10px] font-bold text-slate-500 border-b border-dotted border-slate-200 pb-1">
                    <span>ITEM / QTD x UNIT.</span>
                    <span>SUBTOTAL</span>
                  </div>
                  {dadosCupomVisual.itensCupom.length === 0 ? (
                    <p className="text-[11px] text-slate-400 text-center py-2">
                      Nenhum item lançado nesta comanda.
                    </p>
                  ) : (
                    dadosCupomVisual.itensCupom.map((item, idx) => (
                      <div key={item.id} className="flex justify-between items-end text-[11px]">
                        <div className="min-w-0 pr-2">
                          <p className="font-semibold text-slate-900 truncate">
                            {String(idx + 1).padStart(2, '0')}. {item.produto.nome.toUpperCase()}
                          </p>
                          <p className="text-[10px] text-slate-500 tabular-nums">
                            {item.quantidade} UN x {formatarMoeda(item.produto.preco)}
                          </p>
                        </div>
                        <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                          {formatarMoeda(item.produto.preco * item.quantidade)}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between text-slate-500">
                    <span>Qtd. Total de Itens:</span>
                    <span>{dadosCupomVisual.qtdCupom} un.</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-slate-900 pt-1 border-t border-slate-200 font-sans">
                    <span>TOTAL DA COMANDA</span>
                    <span className="tabular-nums">{formatarMoeda(dadosCupomVisual.totalCupom)}</span>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-dashed border-slate-300 text-center space-y-0.5 text-[10px] text-slate-400 font-sans">
                  <p className="text-slate-600 font-medium">
                    Obrigado pela preferência! Volte sempre.
                  </p>
                  <p>Sem valor fiscal • T-System Beach POS</p>
                </div>
              </div>
            </div>

            <div className="p-4 bg-white border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void imprimirCupomSubcomanda(cupomVisualSubcomanda, dadosCupomVisual.itensCupom, {
                    total: dadosCupomVisual.totalCupom,
                    isPreConta: true
                  })
                }
                className="w-full h-11 rounded-2xl bg-linear-to-b from-emerald-700 to-emerald-900 hover:from-emerald-600 hover:to-emerald-800 text-white text-xs font-medium flex items-center justify-center gap-2 shadow-sm transition-all active:scale-98 cursor-pointer"
              >
                <LucideIcons.Printer size={16} strokeWidth={1.9} />
                <span>Imprimir Cupom da Comanda</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: NOVA / EDITAR SUB-COMANDA DENTRO DA MESA */}
      {modalSubcomanda.aberto && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5 bg-slate-900/45 backdrop-blur-xs animate-in fade-in duration-200 select-none">
          <div
            className="absolute inset-0"
            onClick={() => !salvandoSubcomanda && setModalSubcomanda({ aberto: false })}
          />
          <div className="bg-white rounded-3xl p-4 sm:p-6 w-full max-w-[92vw] sm:max-w-md md:max-w-lg max-h-[85dvh] overflow-y-auto shadow-2xl border border-slate-200 relative z-50 space-y-4 animate-in zoom-in-95 duration-200 font-sans">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                  <LucideIcons.ReceiptText size={18} strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 block">
                    {infoLocal.rotulo}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {modalSubcomanda.editandoId
                      ? 'Editar Comanda / Cliente'
                      : 'Abrir Nova Comanda na Mesa'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={salvandoSubcomanda}
                onClick={() => setModalSubcomanda({ aberto: false })}
                aria-label="Fechar"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {(() => {
                const subEditando = modalSubcomanda.editandoId
                  ? subcomandas.find((s) => s.id === modalSubcomanda.editandoId)
                  : undefined;
                const numeroOpcional = Boolean(
                  modalSubcomanda.editandoId &&
                    subcomandas.length === 1 &&
                    !subEditando?.numeroComanda
                );
                return (
                  <div className="sm:col-span-5">
                    <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-1.5">
                      Nº da Comanda{' '}
                      {numeroOpcional ? (
                        <span className="text-slate-400 font-medium normal-case">(Opcional)</span>
                      ) : (
                        <span className="text-rose-500">*</span>
                      )}
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">
                        #
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={subCartaoInput}
                        onChange={(e) => {
                          setSubCartaoInput(e.target.value.replace(/\D/g, '').slice(0, 5));
                          setErroSubcomanda(null);
                        }}
                        placeholder="Ex: 108"
                        autoFocus={!numeroOpcional}
                        className="w-full h-11 pl-8 pr-4 rounded-2xl bg-slate-50 focus:bg-white border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 text-sm font-bold text-slate-900 tabular-nums outline-none transition-all"
                      />
                    </div>
                  </div>
                );
              })()}

              <div className="sm:col-span-7">
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-1.5">
                  Nome do Cliente <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={subNomeInput}
                  onChange={(e) => {
                    setSubNomeInput(e.target.value);
                    setErroSubcomanda(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleConfirmarSubcomanda();
                    }
                  }}
                  placeholder="Ex: Maria Souza"
                  className="w-full h-11 px-4 rounded-2xl bg-slate-50 focus:bg-white border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 text-sm font-medium text-slate-900 uppercase outline-none transition-all"
                />
              </div>

              {erroSubcomanda && (
                <div className="sm:col-span-12 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-start gap-2">
                  <LucideIcons.AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{erroSubcomanda}</span>
                </div>
              )}
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={salvandoSubcomanda}
                onClick={() => setModalSubcomanda({ aberto: false })}
                className="flex-1 h-11 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={salvandoSubcomanda}
                onClick={() => void handleConfirmarSubcomanda()}
                className="flex-[1.5] h-11 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
              >
                {salvandoSubcomanda ? (
                  <>
                    <LucideIcons.Loader2 size={14} className="animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <>
                    <LucideIcons.Check size={14} strokeWidth={2.5} />
                    <span>{modalSubcomanda.editandoId ? 'Salvar' : 'Abrir Comanda'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Padronizado: Detalhes do Produto para Garçom */}
      <ModalDetalheProduto
        modo="garcom"
        produto={produtoDetalheGarcom}
        aberto={Boolean(produtoDetalheGarcom)}
        onFechar={() => setProdutoDetalheGarcom(null)}
        subtituloContexto={
          modoVisaoGeralAtivo
            ? formatarIdentificacaoLocal(numeroMesaAtual).rotulo
            : `Lançar em: ${
                subcomandaAtiva.nomeCliente ||
                formatarIdentificacaoLocal(numeroMesaAtual).rotulo
              }`
        }
        disponivelParaAdicionar={
          produtoDetalheGarcom ? obterDisponivelGarcom(produtoDetalheGarcom) : null
        }
        categorias={categorias}
        onConfirmar={adicionarProdutoDetalhadoGarcom}
      />
    </div>
  );
}
