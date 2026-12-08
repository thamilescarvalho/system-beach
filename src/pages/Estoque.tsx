// src/pages/Estoque.tsx
import { useState, useMemo, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';
import { Header } from '../components/Header';
import type { Produto, Categoria, MovimentacaoEstoque, SetorProducao } from '../types';
import imageCompression from 'browser-image-compression';
import { MAPA_ICONES_CATEGORIA } from '../utils/iconesCategoria';
import { resolverSetorProduto } from '../utils/setorProducao';
import { temPermissaoModulo } from '../utils/permissoes';
import * as LucideIcons from '../utils/lucideIcons';
import { ModalBase } from '../components/ModalBase';
import { ModalConfirmacao } from '../components/ModalConfirmacao';
import { ModalNotaCompraEstoque } from '../components/financeiro/ModalNotaCompraEstoque';

const OPCOES_ICONES = [
  'Beer', 'Martini', 'CupSoda', 'Coffee', 'Wine', 'WineGlass',
  'UtensilsCrossed', 'Utensils', 'Pizza', 'Sandwich', 'Burger',
  'IceCreamBowl', 'CakeSlice', 'IceCream', 'Croissant', 'Donut',
  'Beef', 'Fish', 'Egg', 'Apple', 'Carrot', 'Grape', 'Banana',
  'Salad', 'Soup', 'Bowl', 'NutOff', 'Candy', 'Cake',
  'ChefHat', 'Package', 'Box', 'Tag', 'Star', 'Flame', 'Snowflake'
];

export function Estoque() {
  const contexto = useAppContext();

  const produtos = useMemo(() => contexto.produtos || [], [contexto.produtos]);
  const categorias = useMemo(() => contexto.categorias || [], [contexto.categorias]);
  const historicoEntradas = useMemo(() => contexto.historicoEstoque || [], [contexto.historicoEstoque]);
  const historicoVendas = useMemo(() => contexto.historicoVendas || [], [contexto.historicoVendas]);
  const garcomLogado = contexto.garcomLogado;

  const isAdmin = garcomLogado?.cargo === 'admin' || garcomLogado?.cargo === 'super_admin';
  const podeGerirEstoque = isAdmin || temPermissaoModulo(garcomLogado, 'estoque');
  const podeLancarNotaCompra =
    contexto.moduloContratado('financeiro') && (isAdmin || temPermissaoModulo(garcomLogado, 'financeiro'));

  // Produtos válidos do catálogo (ignora itens internos de taxa/desconto 998 e 999)
  const produtosComEstoque = useMemo(
    () => produtos.filter(p => p.estoque !== undefined && p.id !== 999 && p.id !== 998),
    [produtos]
  );

  // TOAST DE FEEDBACK NATIVO
  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null);
  const mostrarToast = (mensagem: string, tipo: 'sucesso' | 'erro' = 'sucesso') => {
    setToast({ mensagem, tipo });
    setTimeout(() => setToast(null), 3500);
  };

  // ABAS, BUSCA E FILTROS
  const [busca, setBusca] = useState('');
  const [categoriaAtiva, setCategoriaAtiva] = useState<string | null>(null);
  const [filtroStatusCategoria, setFiltroStatusCategoria] = useState<'todos' | 'repor'>('todos');
  const [abaAtiva, setAbaAtiva] = useState<'saldo' | 'categorias' | 'historico'>('saldo');
  const [modoGerenciarCategorias, setModoGerenciarCategorias] = useState(false);
  const [filtroMovimento, setFiltroMovimento] = useState<'todos' | 'entrada' | 'inventario' | 'estorno'>('todos');
  const [buscaMovimento, setBuscaMovimento] = useState('');

  // ESTADOS DE MODAIS
  const [produtoDetalhe, setProdutoDetalhe] = useState<Produto | null>(null);
  const [modalEntradaAberto, setModalEntradaAberto] = useState(false);
  const [modalInventarioAberto, setModalInventarioAberto] = useState(false);
  const [modalNovoProduto, setModalNovoProduto] = useState(false);
  const [modalNovaCategoriaAberto, setModalNovaCategoriaAberto] = useState(false);
  const [modalNotaCompraAberto, setModalNotaCompraAberto] = useState(false);
  const [carregandoAcaoEstoque, setCarregandoAcaoEstoque] = useState(false);

  const [modalConfirmacao, setModalConfirmacao] = useState<{
    aberto: boolean;
    titulo: string;
    descricao: string;
    textoConfirmar?: string;
    textoCancelar?: string;
    tipo?: 'perigo' | 'aviso' | 'primario';
    carregando?: boolean;
    onConfirmar: () => void | Promise<void>;
  }>({
    aberto: false,
    titulo: '',
    descricao: '',
    onConfirmar: () => {}
  });

  const fecharConfirmacao = () => {
    setModalConfirmacao(prev => ({ ...prev, aberto: false, carregando: false }));
  };

  const produtoDetalheAtual = useMemo(
    () => (produtoDetalhe ? produtos.find(p => p.id === produtoDetalhe.id) ?? produtoDetalhe : null),
    [produtoDetalhe, produtos]
  );

  // CADASTRO / EDIÇÃO DE CATEGORIA
  const [textoNovaCategoria, setTextoNovaCategoria] = useState('');
  const [iconeSelecionado, setIconeSelecionado] = useState<string>('Package');
  const [editandoCategoriaId, setEditandoCategoriaId] = useState<number | null>(null);
  const [salvandoCategoria, setSalvandoCategoria] = useState(false);

  // CADASTRO / EDIÇÃO DE PRODUTO
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [salvandoProduto, setSalvandoProduto] = useState(false);
  const [novoProdNome, setNovoProdNome] = useState('');
  const [novoProdCat, setNovoProdCat] = useState('');
  const [novoProdSubCat, setNovoProdSubCat] = useState('');
  const [novoProdImagemUrl, setNovoProdImagemUrl] = useState('');
  const [novoProdImagemFile, setNovoProdImagemFile] = useState<File | null>(null);
  const [imagemPreview, setImagemPreview] = useState<string | null>(null);
  const [novoProdVenda, setNovoProdVenda] = useState('');
  const [novoProdCusto, setNovoProdCusto] = useState('');
  const [novoProdAtivo, setNovoProdAtivo] = useState(true);
  const [novoProdSetor, setNovoProdSetor] = useState<SetorProducao>('bar');
  const [novoProdDescricao, setNovoProdDescricao] = useState('');
  const [novoProdImagensExtras, setNovoProdImagensExtras] = useState<
    Array<{ url: string; file?: File; preview: string }>
  >([]);
  const [novoProdEmPromocao, setNovoProdEmPromocao] = useState(false);
  const [novoProdPrecoOriginal, setNovoProdPrecoOriginal] = useState('');
  const [novoProdServePessoas, setNovoProdServePessoas] = useState('');
  const [novoProdDestaqueTag, setNovoProdDestaqueTag] = useState('');

  const [qtdForm, setQtdForm] = useState('');
  const [custoDigitado, setCustoDigitado] = useState('');

  // Controle de scroll quando modais estão abertos
  useEffect(() => {
    const algumModalAberto =
      Boolean(produtoDetalheAtual) ||
      modalEntradaAberto ||
      modalInventarioAberto ||
      modalNovoProduto ||
      modalNovaCategoriaAberto ||
      modalConfirmacao.aberto;

    document.body.style.overflow = algumModalAberto ? 'hidden' : 'auto';
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, [
    produtoDetalheAtual,
    modalEntradaAberto,
    modalInventarioAberto,
    modalNovoProduto,
    modalNovaCategoriaAberto,
    modalConfirmacao.aberto
  ]);

  // ÍCONE DINÂMICO LUCIDE
  const renderizarIconeDinamicamente = (
    nomeCategoriaOuIcone: string,
    classesCss = '',
    tamanho = 24
  ) => {
    const isIconName = OPCOES_ICONES.includes(nomeCategoriaOuIcone) || nomeCategoriaOuIcone === 'Package';
    const iconeNome = isIconName
      ? nomeCategoriaOuIcone
      : categorias.find(c => c.nome === nomeCategoriaOuIcone)?.icone || 'Package';
    const IconeComponente = MAPA_ICONES_CATEGORIA[iconeNome] || LucideIcons.Package;
    return <IconeComponente className={classesCss} size={tamanho} strokeWidth={1.9} />;
  };

  // FILTRO DE PRODUTOS (POR BUSCA, CATEGORIA E STATUS)
  const qtdCriticosCategoria = useMemo(() => {
    if (!categoriaAtiva) return 0;
    const catAlvo = categoriaAtiva.trim().toUpperCase();
    return produtosComEstoque.filter(
      p => (p.categoria || '').trim().toUpperCase() === catAlvo && p.ativo !== false && (p.estoque || 0) <= 10
    ).length;
  }, [produtosComEstoque, categoriaAtiva]);

  const produtosExibidos = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const catAlvo = categoriaAtiva ? categoriaAtiva.trim().toUpperCase() : null;
    return produtosComEstoque.filter(p => {
      const nomeProd = (p.nome || '').toLowerCase();
      const catProd = (p.categoria || '').toLowerCase();
      const matchBusca =
        termo === '' ||
        nomeProd.includes(termo) ||
        catProd.includes(termo) ||
        (p.subcategoria && p.subcategoria.toLowerCase().includes(termo)) ||
        (p.descricao && p.descricao.toLowerCase().includes(termo));
      const matchCategoria = !catAlvo || (p.categoria || '').trim().toUpperCase() === catAlvo;
      const matchStatus =
        !categoriaAtiva ||
        filtroStatusCategoria === 'todos' ||
        (p.ativo !== false && (p.estoque || 0) <= 10);
      return matchBusca && matchCategoria && matchStatus;
    });
  }, [produtosComEstoque, busca, categoriaAtiva, filtroStatusCategoria]);

  // PRODUTOS EM NÍVEL CRÍTICO (URGENTE)
  const produtosEmCritico = useMemo(
    () =>
      produtosComEstoque
        .filter(p => p.ativo !== false && (p.estoque || 0) <= 10)
        .sort((a, b) => (a.estoque || 0) - (b.estoque || 0)),
    [produtosComEstoque]
  );

  // PRODUTOS MAIS VENDIDOS (POPULARES)
  const maisVendidos = useMemo(() => {
    const vendasValidas = historicoVendas.filter(v => v.status !== 'cancelada');
    const qtdVendidaPorId = vendasValidas.reduce((acc, venda) => {
      (Array.isArray(venda.itens) ? venda.itens : []).forEach(item => {
        if (item?.produto && item.produto.id !== 999 && item.produto.id !== 998) {
          acc[item.produto.id] = (acc[item.produto.id] || 0) + (item.quantidade || 0);
        }
      });
      return acc;
    }, {} as Record<number, number>);

    return produtosComEstoque
      .map(p => ({ ...p, qtdVendida: qtdVendidaPorId[p.id] || 0 }))
      .filter(p => p.qtdVendida > 0)
      .sort((a, b) => b.qtdVendida - a.qtdVendida)
      .slice(0, 6);
  }, [historicoVendas, produtosComEstoque]);

  // MOVIMENTAÇÕES FILTRADAS
  const movimentosExibidos = useMemo(() => {
    const termo = buscaMovimento.trim().toLowerCase();
    return historicoEntradas.filter(log => {
      const matchTipo = filtroMovimento === 'todos' || log.tipo === filtroMovimento;
      const matchBusca =
        termo === '' ||
        (log.produtoNome || '').toLowerCase().includes(termo) ||
        (log.usuarioNome || '').toLowerCase().includes(termo);
      return matchTipo && matchBusca;
    });
  }, [historicoEntradas, filtroMovimento, buscaMovimento]);

  // FORMATAÇÕES
  const formatarMoeda = (valor: number) =>
    valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const formatarHora = (iso: string) =>
    new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const formatarData = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

  // ==========================================
  // HANDLERS: CATEGORIAS
  // ==========================================
  const abrirModalNovaCategoria = () => {
    setEditandoCategoriaId(null);
    setTextoNovaCategoria('');
    setIconeSelecionado('Package');
    setModalNovaCategoriaAberto(true);
  };

  const abrirModalEditarCategoria = (cat: Categoria) => {
    setEditandoCategoriaId(cat.id);
    setTextoNovaCategoria(cat.nome);
    setIconeSelecionado(cat.icone);
    setModalNovaCategoriaAberto(true);
  };

  const handleSalvarCategoria = async () => {
    const nomeLimpo = textoNovaCategoria.trim().toUpperCase();
    if (!nomeLimpo) {
      mostrarToast('Informe um nome para a categoria.', 'erro');
      return;
    }

    setSalvandoCategoria(true);
    try {
      if (editandoCategoriaId) {
        const catAntiga = categorias.find(c => c.id === editandoCategoriaId);
        await contexto.editarCategoria(editandoCategoriaId, nomeLimpo, iconeSelecionado);
        if (catAntiga && categoriaAtiva === catAntiga.nome) {
          setCategoriaAtiva(nomeLimpo);
        }
        mostrarToast('Categoria atualizada com sucesso!');
      } else {
        await contexto.adicionarCategoria(nomeLimpo, iconeSelecionado);
        mostrarToast('Categoria criada com sucesso!');
      }
      setModalNovaCategoriaAberto(false);
      setTextoNovaCategoria('');
      setIconeSelecionado('Package');
    } catch {
      mostrarToast('Não foi possível salvar a categoria.', 'erro');
    } finally {
      setSalvandoCategoria(false);
    }
  };

  const handleExcluirCategoria = (cat: Categoria) => {
    setModalConfirmacao({
      aberto: true,
      titulo: 'Excluir Categoria?',
      descricao: `Deseja remover a categoria "${cat.nome.toUpperCase()}"? Os produtos cadastrados nela não serão apagados.`,
      textoConfirmar: 'Excluir Categoria',
      tipo: 'perigo',
      onConfirmar: async () => {
        fecharConfirmacao();
        try {
          await contexto.excluirCategoria(cat.id);
          if (categoriaAtiva === cat.nome) {
            setCategoriaAtiva(null);
          }
          mostrarToast('Categoria removida com sucesso.');
        } catch {
          mostrarToast('Erro ao remover categoria.', 'erro');
        }
      }
    });
  };

  const moverCategoria = (index: number, direcao: 'sobe' | 'desce') => {
    const novas = [...categorias];
    if (direcao === 'sobe' && index > 0) {
      [novas[index - 1], novas[index]] = [novas[index], novas[index - 1]];
    } else if (direcao === 'desce' && index < novas.length - 1) {
      [novas[index + 1], novas[index]] = [novas[index], novas[index + 1]];
    }
    const updatedCategorias = novas.map((c, i) => ({ ...c, ordem: i }));
    void contexto.reordenarCategorias(updatedCategorias);
  };

  // ==========================================
  // HANDLERS: PRODUTOS
  // ==========================================
  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setNovoProdImagemFile(file);
      setImagemPreview(URL.createObjectURL(file));
    }
  };

  const handleAdicionarFotoExtra = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNovoProdImagensExtras((prev) => {
      if (prev.length >= 2) return prev;
      return [...prev, { url: '', file, preview: URL.createObjectURL(file) }];
    });
    e.target.value = '';
  };

  const handleRemoverFotoExtra = (indice: number) => {
    setNovoProdImagensExtras((prev) => prev.filter((_, idx) => idx !== indice));
  };

  const abrirModalNovoProduto = () => {
    setEditandoId(null);
    const catInicial = categoriaAtiva || (categorias.length > 0 ? categorias[0].nome : '');
    setNovoProdCat(catInicial);
    setNovoProdSetor(resolverSetorProduto({ nome: '', categoria: catInicial }, categorias));
    setNovoProdNome('');
    setNovoProdSubCat('');
    setNovoProdDescricao('');
    setNovoProdImagemUrl('');
    setNovoProdImagemFile(null);
    setImagemPreview(null);
    setNovoProdImagensExtras([]);
    setNovoProdVenda('');
    setNovoProdCusto('');
    setNovoProdEmPromocao(false);
    setNovoProdPrecoOriginal('');
    setNovoProdServePessoas('');
    setNovoProdDestaqueTag('');
    setNovoProdAtivo(true);
    setModalNovoProduto(true);
  };

  const abrirModalEditarProduto = (produto: Produto) => {
    setEditandoId(produto.id);
    setNovoProdNome(produto.nome);
    setNovoProdCat(produto.categoria);
    setNovoProdSubCat(produto.subcategoria || '');
    setNovoProdDescricao(produto.descricao || '');
    setNovoProdSetor(resolverSetorProduto(produto, categorias));
    setNovoProdImagemUrl(produto.imagem_url || '');
    setNovoProdImagemFile(null);
    setImagemPreview(produto.imagem_url || null);
    setNovoProdImagensExtras(
      (produto.imagens_extras || [])
        .filter((u) => Boolean(u && u.trim() !== ''))
        .slice(0, 2)
        .map((url) => ({ url, preview: url }))
    );
    setNovoProdVenda(produto.preco.toString());
    setNovoProdCusto((produto.precoCusto || 0).toString());
    const temPromo =
      typeof produto.preco_original === 'number' && produto.preco_original > produto.preco;
    setNovoProdEmPromocao(temPromo);
    setNovoProdPrecoOriginal(temPromo && produto.preco_original ? produto.preco_original.toString() : '');
    setNovoProdServePessoas(produto.serve_pessoas ? String(produto.serve_pessoas) : '');
    setNovoProdDestaqueTag(produto.destaque_tag || '');
    setNovoProdAtivo(produto.ativo !== false);
    setProdutoDetalhe(null);
    setModalNovoProduto(true);
  };

  const handleSalvarProduto = async () => {
    if (!novoProdNome.trim() || !novoProdCat || !novoProdVenda.trim()) {
      mostrarToast('Preencha nome, categoria e preço de venda.', 'erro');
      return;
    }

    const precoVendaNum = parseFloat(novoProdVenda.replace(',', '.')) || 0;
    const precoOrigNum = novoProdEmPromocao
      ? parseFloat(novoProdPrecoOriginal.replace(',', '.')) || 0
      : 0;

    if (novoProdEmPromocao && precoOrigNum <= precoVendaNum) {
      mostrarToast(
        'Na promoção, o preço original (De) deve ser maior que o preço de venda atual.',
        'erro'
      );
      return;
    }

    setSalvandoProduto(true);
    let urlFinal = novoProdImagemUrl;
    const imagensExtrasFinais: string[] = [];

    const opcoesCompressao = {
      maxSizeMB: 0.1,
      maxWidthOrHeight: 1024,
      useWebWorker: true,
      initialQuality: 0.8
    };

    if (novoProdImagemFile) {
      try {
        const arquivoComprimido = await imageCompression(novoProdImagemFile, opcoesCompressao);
        const urlUploaded = await contexto.uploadImagemProduto(arquivoComprimido);
        if (urlUploaded) {
          urlFinal = urlUploaded;
        }
      } catch {
        mostrarToast('Não foi possível processar a imagem do produto.', 'erro');
        setSalvandoProduto(false);
        return;
      }
    }

    for (const extra of novoProdImagensExtras) {
      if (extra.file) {
        try {
          const arquivoExtra = await imageCompression(extra.file, opcoesCompressao);
          const urlExtra = await contexto.uploadImagemProduto(arquivoExtra);
          if (urlExtra) imagensExtrasFinais.push(urlExtra);
        } catch {
          mostrarToast('Não foi possível processar uma das fotos extras.', 'erro');
          setSalvandoProduto(false);
          return;
        }
      } else if (extra.url.trim()) {
        imagensExtrasFinais.push(extra.url.trim());
      }
    }

    const dadosSalvar = {
      nome: novoProdNome.trim().toUpperCase(),
      categoria: novoProdCat.trim(),
      subcategoria: novoProdSubCat.trim().toUpperCase(),
      descricao: novoProdDescricao.trim(),
      imagens_extras: imagensExtrasFinais.slice(0, 2),
      preco_original: novoProdEmPromocao ? precoOrigNum : null,
      serve_pessoas: novoProdServePessoas ? Number(novoProdServePessoas) : null,
      destaque_tag: novoProdDestaqueTag.trim() || null,
      setor: novoProdSetor,
      imagem_url: urlFinal,
      preco: precoVendaNum,
      precoCusto: parseFloat(novoProdCusto.replace(',', '.')) || 0,
      ativo: novoProdAtivo
    };

    try {
      if (editandoId) {
        await contexto.editarProduto(editandoId, dadosSalvar);
        mostrarToast('Produto atualizado com sucesso!');
      } else {
        await contexto.adicionarProduto({ ...dadosSalvar, estoque: 0 });
        mostrarToast('Produto cadastrado com sucesso!');
      }

      setModalNovoProduto(false);
      setNovoProdNome('');
      setNovoProdCat('');
      setNovoProdSubCat('');
      setNovoProdDescricao('');
      setNovoProdSetor('bar');
      setNovoProdImagemUrl('');
      setNovoProdImagemFile(null);
      setImagemPreview(null);
      setNovoProdImagensExtras([]);
      setNovoProdVenda('');
      setNovoProdCusto('');
      setNovoProdEmPromocao(false);
      setNovoProdPrecoOriginal('');
      setNovoProdServePessoas('');
      setNovoProdDestaqueTag('');
      setNovoProdAtivo(true);
      setEditandoId(null);
    } catch {
      mostrarToast('Erro ao salvar o produto.', 'erro');
    } finally {
      setSalvandoProduto(false);
    }
  };

  const handleExcluirProduto = (id: number) => {
    const prod = produtos.find(p => p.id === id) || produtoDetalhe;
    setModalConfirmacao({
      aberto: true,
      titulo: 'Excluir Produto?',
      descricao: `Tem certeza que deseja remover "${(prod?.nome || 'este produto').toUpperCase()}" do estoque e do cardápio?`,
      textoConfirmar: 'Excluir Produto',
      tipo: 'perigo',
      onConfirmar: async () => {
        fecharConfirmacao();
        try {
          await contexto.excluirProduto(id);
          setProdutoDetalhe(null);
          mostrarToast('Produto removido do catálogo.');
        } catch {
          mostrarToast('Erro ao excluir produto.', 'erro');
        }
      }
    });
  };

  const handleToggleStatus = async (id: number) => {
    try {
      await contexto.alternarStatusProduto(id);
      setProdutoDetalhe(null);
      mostrarToast('Visibilidade do produto atualizada.');
    } catch {
      mostrarToast('Não foi possível alterar o status.', 'erro');
    }
  };

  // ==========================================
  // HANDLERS: ENTRADA, INVENTÁRIO E DESFAZER MOVIMENTO
  // ==========================================
  const handleConfirmarEntrada = async () => {
    if (!produtoDetalhe) return;
    const qtd = parseInt(qtdForm, 10) || 0;
    const custo =
      custoDigitado.trim() !== ''
        ? parseFloat(custoDigitado.replace(',', '.')) || 0
        : produtoDetalhe.precoCusto || 0;

    if (qtd <= 0) {
      mostrarToast('Informe uma quantidade maior que zero.', 'erro');
      return;
    }

    setCarregandoAcaoEstoque(true);
    try {
      await contexto.darEntradaEstoque(
        produtoDetalhe.id,
        qtd,
        custo,
        garcomLogado?.nome || 'Admin'
      );
      mostrarToast(`+${qtd} un. adicionadas em ${produtoDetalhe.nome.toUpperCase()}!`);
      fecharModaisEstoque();
    } catch {
      mostrarToast('Erro ao registrar entrada de estoque.', 'erro');
    } finally {
      setCarregandoAcaoEstoque(false);
    }
  };

  const handleConfirmarInventario = async () => {
    if (!produtoDetalhe || qtdForm.trim() === '') {
      mostrarToast('Informe a quantidade física contada.', 'erro');
      return;
    }
    const qtdFisica = parseInt(qtdForm, 10);
    if (isNaN(qtdFisica) || qtdFisica < 0) {
      mostrarToast('A quantidade não pode ser negativa.', 'erro');
      return;
    }

    setCarregandoAcaoEstoque(true);
    try {
      await contexto.registrarInventario(
        produtoDetalhe.id,
        qtdFisica,
        garcomLogado?.nome || 'Admin'
      );
      mostrarToast(`Estoque de ${produtoDetalhe.nome.toUpperCase()} ajustado para ${qtdFisica} un.`);
      fecharModaisEstoque();
    } catch {
      mostrarToast('Erro ao registrar ajuste de balanço.', 'erro');
    } finally {
      setCarregandoAcaoEstoque(false);
    }
  };

  const handleDesfazerMovimento = (log: MovimentacaoEstoque) => {
    if (!podeGerirEstoque) return;

    const tipoTexto =
      log.tipo === 'entrada' ? 'compra' : log.tipo === 'estorno' ? 'estorno' : 'ajuste de balanço';
    const sinalQtd = log.quantidade > 0 ? `+${log.quantidade}` : `${log.quantidade}`;

    setModalConfirmacao({
      aberto: true,
      titulo: 'Desfazer Lançamento?',
      descricao: `Deseja desfazer e excluir este registro de ${tipoTexto} (${sinalQtd} un. em "${log.produtoNome}")?\n\nO saldo atual do produto será revertido automaticamente.`,
      textoConfirmar: 'Desfazer e Excluir',
      tipo: 'perigo',
      onConfirmar: async () => {
        setModalConfirmacao(prev => ({ ...prev, carregando: true }));
        try {
          await contexto.excluirMovimentacaoEstoque(log.id);
          fecharConfirmacao();
          mostrarToast(`Lançamento de ${log.produtoNome} desfeito com sucesso!`);
        } catch (err) {
          fecharConfirmacao();
          mostrarToast(
            err instanceof Error ? err.message : 'Não foi possível desfazer o lançamento.',
            'erro'
          );
        }
      }
    });
  };

  const fecharModaisEstoque = () => {
    setModalEntradaAberto(false);
    setModalInventarioAberto(false);
    setQtdForm('');
    setCustoDigitado('');
    setProdutoDetalhe(null);
  };

  // ==========================================
  // RENDER CARD DE PRODUTO
  // ==========================================
  const renderProdutoCard = (produto: Produto) => {
    const estoqueAtual = produto.estoque || 0;
    const ativo = produto.ativo !== false;
    const esgotado = estoqueAtual <= 0;
    const critico = estoqueAtual > 0 && estoqueAtual <= 10;
    const setorProd = resolverSetorProduto(produto, categorias);

    return (
      <button
        key={produto.id}
        type="button"
        onClick={() => setProdutoDetalhe(produto)}
        className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl border text-left transition-all duration-150 cursor-pointer group ${
          ativo
            ? 'bg-white border-slate-200 hover:border-emerald-300 hover:shadow-sm shadow-2xs'
            : 'bg-slate-50 border-slate-200/80 opacity-65'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {produto.imagem_url ? (
            <img
              src={produto.imagem_url}
              alt={produto.nome}
              className="w-12 h-12 rounded-xl object-cover border border-slate-100 bg-slate-50 shrink-0 group-hover:scale-105 transition-transform"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-slate-100/80 border border-slate-200/60 flex items-center justify-center shrink-0 text-slate-500 group-hover:bg-emerald-50 group-hover:text-emerald-700 transition-colors">
              {renderizarIconeDinamicamente(produto.categoria, '', 20)}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h3
              className={`text-sm font-semibold uppercase truncate ${
                ativo ? 'text-slate-900' : 'text-slate-400 line-through'
              }`}
            >
              {produto.nome}
            </h3>

            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md uppercase tracking-wider border ${
                  setorProd === 'bar'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                    : 'bg-amber-50 text-amber-700 border-amber-200/80'
                }`}
              >
                {setorProd === 'bar' ? (
                  <LucideIcons.Beer size={10} />
                ) : (
                  <LucideIcons.ChefHat size={10} />
                )}
                <span>{setorProd === 'bar' ? 'Bar' : 'Cozinha'}</span>
              </span>
              {!categoriaAtiva && (
                <span className="text-xs font-medium text-slate-400 uppercase truncate">
                  {produto.categoria}
                </span>
              )}
              {produto.subcategoria && (
                <span className="text-xs font-medium text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded-md uppercase truncate">
                  {produto.subcategoria}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 mt-1 text-xs tabular-nums">
              <span className="font-semibold text-slate-800">{formatarMoeda(produto.preco)}</span>
              {typeof produto.precoCusto === 'number' && produto.precoCusto > 0 && (
                <span className="text-slate-400">• Custo {formatarMoeda(produto.precoCusto)}</span>
              )}
            </div>
          </div>
        </div>

        <div className="pl-2 flex flex-col items-end justify-center gap-1 shrink-0">
          <div className="flex items-baseline gap-1">
            <span
              className={`text-lg font-bold leading-none tabular-nums ${
                !ativo
                  ? 'text-slate-400'
                  : esgotado
                    ? 'text-rose-600'
                    : critico
                      ? 'text-amber-600'
                      : 'text-slate-900'
              }`}
            >
              {estoqueAtual}
            </span>
            <span className="text-xs font-medium text-slate-400">un</span>
          </div>

          {!ativo ? (
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500">
              Oculto
            </span>
          ) : esgotado ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-rose-50 text-rose-700">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
              <span>Esgotado</span>
            </span>
          ) : critico ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span>Baixo</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span>Normal</span>
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="min-h-dvh bg-slate-50 font-sans pt-20 md:pt-24 md:pl-18 pb-28 md:pb-14 relative overflow-x-hidden select-none text-slate-800">
      {/* TOAST FLUTUANTE */}
      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-100 animate-in fade-in slide-in-from-top-4 duration-300 w-11/12 max-w-sm flex justify-center pointer-events-none">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl border backdrop-blur-md flex items-center gap-2.5 text-xs font-semibold tracking-tight pointer-events-auto ${
              toast.tipo === 'sucesso'
                ? 'bg-slate-900 text-emerald-400 border-emerald-500/30'
                : 'bg-slate-900 text-rose-400 border-rose-500/30'
            }`}
          >
            {toast.tipo === 'sucesso' ? (
              <LucideIcons.CheckCircle2 size={17} className="shrink-0" />
            ) : (
              <LucideIcons.AlertCircle size={17} className="shrink-0" />
            )}
            <span className="truncate">{toast.mensagem}</span>
          </div>
        </div>
      )}

      <Header />

      {/* BARRA SUPERIOR: ABAS E BOTÃO DE AÇÃO */}
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 md:px-8 mb-5 relative z-10 flex flex-col sm:flex-row justify-between items-center gap-3">
        {/* Menu de Abas */}
        <div className="bg-slate-200/70 p-1 rounded-2xl flex w-full sm:w-auto sm:min-w-80 gap-1">
          <button
            type="button"
            onClick={() => {
              setAbaAtiva('saldo');
              setCategoriaAtiva(null);
              setFiltroStatusCategoria('todos');
            }}
            className={`flex-1 py-2 px-4 text-xs font-semibold transition-all rounded-xl cursor-pointer ${
              abaAtiva === 'saldo'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Estoque
          </button>
          <button
            type="button"
            onClick={() => {
              setAbaAtiva('categorias');
              setBusca('');
            }}
            className={`flex-1 py-2 px-4 text-xs font-semibold transition-all rounded-xl cursor-pointer ${
              abaAtiva === 'categorias'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Categorias
          </button>
          <button
            type="button"
            onClick={() => {
              setAbaAtiva('historico');
              setCategoriaAtiva(null);
              setFiltroStatusCategoria('todos');
            }}
            className={`flex-1 py-2 px-4 text-xs font-semibold transition-all rounded-xl cursor-pointer ${
              abaAtiva === 'historico'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Movimentos
          </button>
        </div>

        {/* Botões Rápidos */}
        <div className="w-full sm:w-auto flex items-center justify-end gap-2">
          {abaAtiva === 'categorias' && !categoriaAtiva ? (
            <>
              {categorias.length > 0 && (
                <button
                  type="button"
                  onClick={() => setModoGerenciarCategorias(prev => !prev)}
                  className={`h-9 px-3.5 rounded-full text-xs font-medium border transition-all flex items-center gap-1.5 cursor-pointer ${
                    modoGerenciarCategorias
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100 shadow-2xs'
                  }`}
                >
                  <LucideIcons.SlidersHorizontal size={13} />
                  <span>{modoGerenciarCategorias ? 'Concluir' : 'Organizar'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={abrirModalNovaCategoria}
                className="flex-1 sm:flex-none justify-center flex items-center gap-1 bg-slate-900 hover:bg-slate-800 shadow-xs px-4 h-9 rounded-full text-xs font-semibold text-white transition-all cursor-pointer whitespace-nowrap"
              >
                <LucideIcons.Plus size={14} strokeWidth={2.5} />
                <span>Categoria</span>
              </button>
            </>
          ) : (
            <>
              {podeLancarNotaCompra && (
                <button
                  type="button"
                  onClick={() => setModalNotaCompraAberto(true)}
                  className="flex-1 sm:flex-initial justify-center flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-800 shadow-xs px-4 h-9 rounded-full text-xs font-semibold text-white transition-all cursor-pointer whitespace-nowrap"
                >
                  <LucideIcons.Plus size={14} strokeWidth={2.5} />
                  <span>Compra</span>
                </button>
              )}
              <button
                type="button"
                onClick={abrirModalNovoProduto}
                className="flex-1 sm:flex-initial justify-center flex items-center gap-1.5 bg-slate-500 hover:bg-slate-800 shadow-xs px-4 h-9 rounded-full text-xs font-semibold text-white transition-all cursor-pointer whitespace-nowrap"
              >
                <LucideIcons.Plus size={14} strokeWidth={2.5} />
                <span>Produto</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* CONTEÚDO PRINCIPAL */}
      <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 md:px-8 space-y-5 relative z-10">
        {/* ABA 1: ESTOQUE */}
        {abaAtiva === 'saldo' && (
          <div className="animate-in fade-in duration-200 space-y-5">
            {/* BARRA DE PESQUISA */}
            <div className="relative max-w-2xl mx-auto">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                <LucideIcons.Search size={17} strokeWidth={2} />
              </div>
              <input
                type="text"
                placeholder="Buscar produto"
                value={busca}
                onChange={e => setBusca(e.target.value)}
                className="w-full pl-11 pr-11 h-11 bg-white border border-slate-200 rounded-full shadow-2xs focus:outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 font-medium text-sm text-slate-800 transition-all placeholder:text-slate-400"
              />
              {busca !== '' && (
                <button
                  type="button"
                  onClick={() => setBusca('')}
                  className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                >
                  <LucideIcons.X size={17} strokeWidth={2} />
                </button>
              )}
            </div>

            {busca.trim() === '' ? (
              /* VISÃO GERAL: URGENTE + POPULARES  */
              <div className="space-y-4">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-semibold text-slate-500 tracking-wide uppercase">
                    Visão geral
                  </h2>
                  <button
                    type="button"
                    onClick={() => setAbaAtiva('categorias')}
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-900 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Ver categorias ({categorias.length})</span>
                    <LucideIcons.ChevronRight size={14} />
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                  {/* CARD 1: URGENTE */}
                  <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-xs border border-slate-200">
                    <div className="flex items-center justify-between mb-3.5">
                      <h3 className="text-xs font-medium text-slate-500 flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                        <span>Reposição</span>
                      </h3>
                      <span className="text-xs font-medium text-slate-500 bg-slate-50 px-2.5 py-0.5 rounded-full">
                        {produtosEmCritico.length}{' '}
                        {produtosEmCritico.length === 1 ? 'alerta' : 'alertas'}
                      </span>
                    </div>

                    {produtosEmCritico.length === 0 ? (
                      <div className="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col items-center gap-2">
                        <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center">
                          <LucideIcons.ShieldCheck size={20} strokeWidth={2} />
                        </div>
                        <p className="text-xs text-slate-400">
                          Todos os itens ativos estão com mais de 10 unidades.
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {produtosEmCritico.slice(0, 6).map(p => {
                          const zerado = (p.estoque || 0) <= 0;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setProdutoDetalhe(p)}
                              className="w-full flex justify-between items-center bg-slate-50/70 hover:bg-rose-50/50 p-3 rounded-2xl border border-slate-200/60 hover:border-rose-200 transition-all text-left cursor-pointer group"
                            >
                              <div className="flex items-center gap-3 min-w-0 pr-2">
                                <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center text-rose-500 shrink-0">
                                  {renderizarIconeDinamicamente(p.categoria, '', 18)}
                                </div>
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-800 text-xs uppercase block truncate">
                                    {p.nome}
                                  </span>
                                  <span className="text-xs text-slate-400 uppercase truncate block">
                                    {p.categoria}
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${
                                    zerado
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {zerado ? 'Esgotado' : `${p.estoque} un`}
                                </span>
                                <LucideIcons.ChevronRight
                                  size={14}
                                  className="text-slate-300 group-hover:text-slate-600 transition-colors"
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* CARD 2: POPULARES */}
                  <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-xs border border-slate-200">
                    <div className="flex items-center justify-between mb-3.5">
                      <h3 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
                        <LucideIcons.Star size={15} className="text-amber-500 fill-amber-400" />
                        <span>Mais vendidos</span>
                      </h3>
                      <span className="text-xs font-medium text-slate-500 bg-slate-50 px-2.5 py-0.5 rounded-full">
                        Top
                      </span>
                    </div>

                    {maisVendidos.length === 0 ? (
                      <div className="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col items-center gap-2">
                        <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center">
                          <LucideIcons.TrendingUp size={20} strokeWidth={2} />
                        </div>
                        <p className="text-slate-700 font-semibold text-xs">
                          Sem vendas registradas
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {maisVendidos.map((p, index) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setProdutoDetalhe(p)}
                            className="w-full flex justify-between items-center p-3 rounded-2xl bg-slate-50/70 hover:bg-amber-50/40 transition-all border border-slate-200/60 hover:border-amber-200 text-left cursor-pointer group"
                          >
                            <div className="flex items-center gap-3 min-w-0 pr-2">
                              <span className="w-8 h-8 shrink-0 rounded-4xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold text-xs tabular-nums">
                                {index + 1}º
                              </span>
                              <div className="min-w-0">
                                <span className="font-semibold text-slate-700 text-xs uppercase block truncate">
                                  {p.nome}
                                </span>
                                <span className="text-xs text-slate-400">
                                  Saldo: {p.estoque || 0} un
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full font-semibold text-xs tabular-nums">
                                {p.qtdVendida} vendidos
                              </span>
                              <LucideIcons.ChevronRight
                                size={14}
                                className="text-slate-300 group-hover:text-amber-600 transition-colors"
                              />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* RESULTADOS DA PESQUISA DIRETA NA ABA ESTOQUE */
              <div className="space-y-3.5 animate-in fade-in duration-200">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Resultados ({produtosExibidos.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setBusca('')}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Limpar busca
                  </button>
                </div>

                {produtosExibidos.length === 0 ? (
                  <div className="text-center py-14 bg-white rounded-3xl border border-dashed border-slate-200">
                    <p className="text-slate-400 font-medium text-xs">
                      Nenhum produto encontrado para "{busca}".
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                    {produtosExibidos.map(renderProdutoCard)}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* ABA 2: CATEGORIAS E PRODUTOS DA CATEGORIA                 */}
        {/* ========================================================= */}
        {abaAtiva === 'categorias' && (
          <div className="animate-in fade-in duration-200 space-y-5">
            {!categoriaAtiva ? (
              <>
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-semibold text-slate-500 tracking-wide uppercase">
                    {modoGerenciarCategorias ? 'Organizar categorias' : 'Categorias do cardápio'}
                  </h2>
                  <span className="text-xs text-slate-400 font-medium">
                    {categorias.length} {categorias.length === 1 ? 'categoria' : 'categorias'}
                  </span>
                </div>

                {categorias.length === 0 ? (
                  <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-slate-200 shadow-2xs">
                    <p className="text-slate-400 font-medium text-xs mb-4">
                      Você ainda não criou nenhuma categoria.
                    </p>
                    <button
                      type="button"
                      onClick={abrirModalNovaCategoria}
                      className="bg-emerald-50 text-emerald-800 font-semibold px-5 py-2.5 rounded-full text-xs border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
                    >
                      Criar primeira categoria
                    </button>
                  </div>
                ) : !modoGerenciarCategorias ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {categorias.map(cat => {
                      const catNomeUpper = cat.nome.trim().toUpperCase();
                      const itensNessaCat = produtosComEstoque.filter(
                        p => p.categoria.trim().toUpperCase() === catNomeUpper
                      ).length;
                      return (
                        <div key={cat.id} className="relative group">
                          <button
                            type="button"
                            onClick={() => {
                              setCategoriaAtiva(cat.nome);
                              setFiltroStatusCategoria('todos');
                            }}
                            className="w-full bg-white border border-slate-200 p-4 rounded-2xl flex flex-col items-center justify-center gap-2 shadow-2xs hover:border-emerald-300 hover:shadow-sm transition-all cursor-pointer"
                          >
                            <div className="w-11 h-11 bg-slate-50 rounded-xl flex items-center justify-center border border-slate-100 text-slate-600 group-hover:bg-emerald-50 group-hover:text-emerald-700 transition-colors">
                              {renderizarIconeDinamicamente(cat.icone, '', 22)}
                            </div>
                            <div className="text-center w-full mt-0.5">
                              <span className="font-semibold text-slate-800 text-xs uppercase block truncate group-hover:text-emerald-800">
                                {cat.nome}
                              </span>
                              <span className="text-xs text-slate-400 font-medium block mt-0.5">
                                {itensNessaCat} {itensNessaCat === 1 ? 'item' : 'itens'}
                              </span>
                            </div>
                          </button>

                          {podeGerirEstoque && (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                abrirModalEditarCategoria(cat);
                              }}
                              title={`Editar ${cat.nome}`}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 absolute top-2 right-2 w-7 h-7 rounded-full bg-slate-100 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 border border-slate-200 flex items-center justify-center transition-all cursor-pointer"
                            >
                              <LucideIcons.Pencil size={12} strokeWidth={2.2} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* MODO ORGANIZAR */
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {categorias.map((cat, index) => {
                      const catNomeUpper = cat.nome.trim().toUpperCase();
                      const numProdutos = produtosComEstoque.filter(
                        p => p.categoria.trim().toUpperCase() === catNomeUpper
                      ).length;
                      return (
                        <div
                          key={cat.id}
                          className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex items-center justify-between hover:border-slate-300 transition-all"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="flex flex-col gap-0.5 pl-1">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moverCategoria(index, 'sobe')}
                                className="text-slate-400 hover:text-emerald-700 disabled:opacity-25 transition-colors cursor-pointer"
                                title="Mover para cima"
                              >
                                <LucideIcons.ChevronUp size={18} strokeWidth={2.4} />
                              </button>
                              <button
                                type="button"
                                disabled={index === categorias.length - 1}
                                onClick={() => moverCategoria(index, 'desce')}
                                className="text-slate-400 hover:text-emerald-700 disabled:opacity-25 transition-colors cursor-pointer"
                                title="Mover para baixo"
                              >
                                <LucideIcons.ChevronDown size={18} strokeWidth={2.4} />
                              </button>
                            </div>

                            <div className="w-11 h-11 bg-slate-50 rounded-xl flex items-center justify-center border border-slate-100 shrink-0 text-emerald-700">
                              {renderizarIconeDinamicamente(cat.icone, '', 20)}
                            </div>

                            <div className="min-w-0 flex-1 pr-2">
                              <h4 className="font-semibold text-slate-800 text-xs sm:text-sm uppercase truncate">
                                {cat.nome}
                              </h4>
                              <span className="text-xs font-medium text-slate-400">
                                {numProdutos} {numProdutos === 1 ? 'item' : 'itens'}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 pr-1">
                            <button
                              type="button"
                              onClick={() => abrirModalEditarCategoria(cat)}
                              className="w-8 h-8 rounded-xl bg-slate-50 text-slate-600 flex items-center justify-center hover:bg-emerald-50 hover:text-emerald-700 border border-slate-200 transition-colors cursor-pointer"
                              title="Editar categoria"
                            >
                              <LucideIcons.Pencil size={15} strokeWidth={2} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExcluirCategoria(cat)}
                              className="w-8 h-8 rounded-xl bg-slate-50 text-slate-600 flex items-center justify-center hover:bg-rose-50 hover:text-rose-600 border border-slate-200 transition-colors cursor-pointer"
                              title="Excluir categoria"
                            >
                              <LucideIcons.Trash2 size={15} strokeWidth={2} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              /* PRODUTOS DA CATEGORIA SELECIONADA */
              <div className="space-y-4 animate-in fade-in duration-200">
                <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCategoriaAtiva(null);
                        setFiltroStatusCategoria('todos');
                        setBusca('');
                      }}
                      aria-label="Voltar para categorias"
                      className="w-9 h-9 flex items-center justify-center bg-slate-50 border border-slate-200 rounded-full text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                    >
                      <LucideIcons.ArrowLeft size={16} strokeWidth={2.2} />
                    </button>

                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                      {renderizarIconeDinamicamente(categoriaAtiva, '', 18)}
                    </div>

                    <div className="min-w-0">
                      <h2 className="text-sm sm:text-base font-bold text-slate-900 uppercase truncate">
                        {categoriaAtiva}
                      </h2>
                      <p className="text-xs text-slate-400 truncate">
                        {produtosExibidos.length}{' '}
                        {produtosExibidos.length === 1 ? 'produto' : 'produtos'}
                        {qtdCriticosCategoria > 0 && filtroStatusCategoria === 'todos' && (
                          <span className="text-rose-600 font-medium">
                            {' '}
                            • {qtdCriticosCategoria} para repor
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <div className="flex items-center gap-1 p-1 rounded-full bg-slate-100 self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => setFiltroStatusCategoria('todos')}
                        className={`h-7 px-3 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                          filtroStatusCategoria === 'todos'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setFiltroStatusCategoria('repor')}
                        className={`h-7 px-3 rounded-full text-xs font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          filtroStatusCategoria === 'repor'
                            ? 'bg-white text-rose-700 shadow-2xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <span>Repor</span>
                        {qtdCriticosCategoria > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-semibold leading-none tabular-nums">
                            {qtdCriticosCategoria}
                          </span>
                        )}
                      </button>
                    </div>

                    <div className="relative w-full sm:w-56">
                      <LucideIcons.Search
                        size={14}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        type="text"
                        placeholder={`Buscar em ${categoriaAtiva.toUpperCase()}...`}
                        value={busca}
                        onChange={e => setBusca(e.target.value)}
                        className="w-full h-9 pl-9 pr-8 bg-slate-50 border border-slate-200 rounded-full text-xs text-slate-800 outline-none focus:bg-white focus:border-emerald-600 transition-all"
                      />
                      {busca && (
                        <button
                          type="button"
                          onClick={() => setBusca('')}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <LucideIcons.X size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {produtosExibidos.length === 0 ? (
                  <div className="text-center py-14 bg-white rounded-3xl border border-dashed border-slate-200">
                    <p className="text-slate-400 font-medium text-xs mb-3">
                      {filtroStatusCategoria === 'repor'
                        ? 'Nenhum produto precisando reposição nesta categoria.'
                        : 'Nenhum produto nesta categoria.'}
                    </p>
                    {filtroStatusCategoria === 'repor' ? (
                      <button
                        type="button"
                        onClick={() => setFiltroStatusCategoria('todos')}
                        className="h-9 px-5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                      >
                        Ver todos os produtos
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={abrirModalNovoProduto}
                        className="h-9 px-5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold hover:bg-emerald-100 transition-colors cursor-pointer"
                      >
                        + Adicionar produto em {categoriaAtiva.toUpperCase()}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                    {produtosExibidos.map(renderProdutoCard)}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ========================================================= */}
        {/* ABA 3: MOVIMENTOS (COM OPÇÃO DE DESFAZER/EXCLUIR P/ ADMIN) */}
        {/* ========================================================= */}
        {abaAtiva === 'historico' && (
          <div className="animate-in fade-in duration-200 space-y-5">
            {/* Barra de Filtros e Busca de Movimentações */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'entrada', label: 'Compras' },
                    { id: 'inventario', label: 'Ajustes' },
                    { id: 'estorno', label: 'Estornos' }
                  ] as const
                ).map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroMovimento(f.id)}
                    className={`h-8 px-3.5 rounded-full text-xs font-medium transition-all shrink-0 cursor-pointer ${
                      filtroMovimento === f.id
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-white text-slate-500 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <LucideIcons.Search
                  size={15}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={buscaMovimento}
                  onChange={e => setBuscaMovimento(e.target.value)}
                  className="w-full h-9 pl-9 pr-8 bg-white border border-slate-200 rounded-full text-xs text-slate-800 outline-none focus:border-emerald-600 transition-all shadow-2xs"
                />
                {buscaMovimento && (
                  <button
                    type="button"
                    onClick={() => setBuscaMovimento('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <LucideIcons.X size={14} />
                  </button>
                )}
              </div>
            </div>

            {movimentosExibidos.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-3xl border border-dashed border-slate-300 shadow-xs">
                <p className="text-slate-400 font-semibold text-xs uppercase tracking-widest">
                  Nenhuma movimentação encontrada.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                {movimentosExibidos.map(log => {
                  const isEntrada = log.tipo === 'entrada';
                  const isEstorno = log.tipo === 'estorno';

                  return (
                    <div
                      key={log.id}
                      className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-xs flex flex-col justify-between gap-3 hover:border-slate-300 transition-all"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            <span
                              className={`text-xs px-2 py-0.5 rounded-md font-bold uppercase tracking-widest border ${
                                isEntrada
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : isEstorno
                                    ? 'bg-slate-50 text-rose-700 border-rose-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {isEntrada ? 'Compra' : isEstorno ? 'Estorno' : 'Ajuste'}
                            </span>

                            {log.notaCompraId && (
                              <span className="text-xs px-2 py-0.5 rounded-md font-semibold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                                Nota Compra
                              </span>
                            )}

                            <span className="text-xs text-slate-400 font-medium tabular-nums">
                              {formatarData(log.data)} às {formatarHora(log.data)}
                            </span>
                          </div>

                          <h4 className="font-bold text-slate-800 text-sm tracking-tight uppercase truncate">
                            {log.produtoNome}
                          </h4>

                          <p className="text-xs text-slate-400 font-medium mt-0.5 truncate">
                            Lançado por: <span className="text-slate-600">{log.usuarioNome}</span>
                            {isEntrada && log.precoCusto > 0 && (
                              <span> • Custo: {formatarMoeda(log.precoCusto)}</span>
                            )}
                          </p>
                        </div>

                        <div className="text-right pl-3 border-l border-slate-100 shrink-0 flex flex-col items-end justify-center">
                          <span
                            className={`font-bold text-lg tabular-nums leading-none ${
                              log.quantidade > 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {log.quantidade > 0 ? `+${log.quantidade}` : log.quantidade}
                          </span>
                          <span className="text-xs font-semibold uppercase tracking-widest text-slate-400 mt-1">
                            unid.
                          </span>
                        </div>
                      </div>

                      {/* AÇÃO ADMIN: DESFAZER / EXCLUIR LANÇAMENTO */}
                      {podeGerirEstoque && (
                        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                          {log.notaCompraId ? (
                            <span className="text-xs text-slate-400">
                              Vinculado à uma Compra (estorne pelo Financeiro)
                            </span>
                          ) : (
                            <>
                              <span className="text-xs text-slate-400">
                                Reverte o saldo automaticamente
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDesfazerMovimento(log)}
                                className="h-7 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200/80 text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0"
                                title="Desfazer e excluir este lançamento de estoque"
                              >
                                <LucideIcons.RotateCcw size={12} strokeWidth={2.2} />
                                <span>Desfazer</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* MODAL: CRIAR / EDITAR CATEGORIA                           */}
      {modalNovaCategoriaAberto && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200 font-sans">
          <div
            className="absolute inset-0"
            onClick={() => !salvandoCategoria && setModalNovaCategoriaAberto(false)}
          />
          <div className="bg-white rounded-3xl p-4 sm:p-6 w-full max-w-[92vw] sm:max-w-md md:max-w-lg shadow-2xl border border-slate-200 relative animate-in zoom-in-95 duration-200 flex flex-col max-h-[85dvh] overflow-hidden">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 shrink-0">
              <h3 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 uppercase">
                {editandoCategoriaId ? 'Editar Categoria' : 'Nova Categoria'}
              </h3>
              <button
                type="button"
                onClick={() => setModalNovaCategoriaAberto(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 px-0.5 pb-2 flex-1 min-h-0">
              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1.5">
                  Nome da categoria
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder="Ex: Cervejas"
                  value={textoNovaCategoria}
                  onChange={e => setTextoNovaCategoria(e.target.value)}
                  className="w-full h-11 bg-slate-50 px-4 rounded-2xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white font-semibold uppercase text-slate-800 text-sm transition-all"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1.5">
                  Ícone visual
                </label>
                <div className="h-44 sm:h-48 overflow-y-auto bg-slate-50 border border-slate-200 rounded-2xl p-2.5 grid grid-cols-5 sm:grid-cols-6 gap-2">
                  {OPCOES_ICONES.map(iconeName => {
                    const isSelected = iconeName === iconeSelecionado;
                    return (
                      <button
                        key={iconeName}
                        type="button"
                        onClick={() => setIconeSelecionado(iconeName)}
                        className={`h-11 rounded-xl flex items-center justify-center transition-all active:scale-90 cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-700 text-white shadow-xs border border-emerald-700'
                            : 'bg-white text-slate-500 border border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200'
                        }`}
                      >
                        {renderizarIconeDinamicamente(iconeName, '', 20)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex gap-2.5 mt-5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setModalNovaCategoriaAberto(false)}
                disabled={salvandoCategoria}
                className="flex-1 h-11 bg-slate-100 text-slate-600 font-semibold uppercase tracking-wider rounded-2xl text-xs transition-all hover:bg-slate-200 active:scale-95 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSalvarCategoria}
                disabled={salvandoCategoria}
                className="flex-1 h-11 bg-slate-900 text-white font-semibold uppercase tracking-wider rounded-2xl text-xs transition-all hover:bg-slate-800 shadow-xs active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
              >
                {salvandoCategoria ? (
                  <LucideIcons.Loader2 size={15} className="animate-spin" />
                ) : (
                  <span>{editandoCategoriaId ? 'Salvar' : 'Criar'}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: CRIAR / EDITAR PRODUTO                             */}
      {/* ========================================================= */}
      <ModalBase
        aberto={modalNovoProduto}
        onFechar={() => setModalNovoProduto(false)}
        bloqueado={salvandoProduto}
        tamanho="lg"
        zIndexClass="z-60"
        titulo={editandoId ? 'Editar produto' : 'Novo produto'}
        subtitulo={
          editandoId
            ? 'Dados, descrição do cardápio, fotos, promoção e preparo'
            : 'Cadastro completo para estoque e cardápio digital'
        }
        icone={<LucideIcons.Package size={19} />}
        tomIcone="emerald"
        footer={
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => !salvandoProduto && setModalNovoProduto(false)}
              disabled={salvandoProduto}
              className="h-10 px-5 rounded-xl text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 font-medium text-xs transition-colors disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSalvarProduto}
              disabled={salvandoProduto}
              className="h-10 px-6 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl text-xs transition-all flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer shadow-xs"
            >
              {salvandoProduto ? (
                <>
                  <LucideIcons.Loader2 size={14} className="animate-spin" />
                  <span>Salvando...</span>
                </>
              ) : (
                <>
                  <LucideIcons.Check size={14} strokeWidth={2.5} />
                  <span>{editandoId ? 'Salvar alterações' : 'Cadastrar produto'}</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Coluna Esquerda (Desktop): Fotos (até 3), Área de Preparo e Visibilidade */}
          <div className="md:col-span-5 space-y-3.5 sm:space-y-4">
            {/* Galeria de Fotos do Produto (até 3 fotos) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-600">
                  Fotos do produto (até 3)
                </label>
                <span className="text-xs text-slate-400">Opcional</span>
              </div>

              <div className="flex items-center justify-center px-4 py-3 md:py-4 border border-dashed border-slate-300 rounded-2xl relative hover:border-emerald-500 hover:bg-slate-50/70 transition-colors bg-slate-50/40 group cursor-pointer overflow-hidden min-h-24">
                {imagemPreview ? (
                  <div className="relative inline-block">
                    <img
                      src={imagemPreview}
                      alt="Foto principal"
                      className="mx-auto h-24 w-24 object-cover rounded-2xl shadow-xs border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setImagemPreview(null);
                        setNovoProdImagemFile(null);
                        setNovoProdImagemUrl('');
                      }}
                      aria-label="Remover foto principal"
                      className="absolute -top-2 -right-2 bg-rose-100 text-rose-600 rounded-full p-1 shadow-xs hover:bg-rose-200 transition-colors border border-rose-200 cursor-pointer"
                    >
                      <LucideIcons.X size={13} strokeWidth={2.5} />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 pointer-events-none">
                    <div className="h-10 w-10 text-slate-400 bg-white border border-slate-200 rounded-xl flex items-center justify-center group-hover:text-emerald-700 group-hover:border-emerald-200 transition-colors shrink-0">
                      <LucideIcons.ImagePlus size={18} strokeWidth={1.8} />
                    </div>
                    <div className="text-left">
                      <p className="text-xs font-medium text-slate-600">
                        <span className="text-emerald-700 font-semibold">Toque</span> para escolher foto principal
                      </p>
                      <p className="text-xs text-slate-400">PNG, JPG ou WEBP (máx. 5MB)</p>
                    </div>
                  </div>
                )}
                {!imagemPreview && (
                  <input
                    type="file"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    accept="image/png, image/jpeg, image/jpg, image/webp"
                    onChange={handleImageChange}
                  />
                )}
              </div>

              {/* Fotos extras (até 2 adicionais) */}
              <div className="grid grid-cols-2 gap-2">
                {novoProdImagensExtras.map((extra, idx) => (
                  <div
                    key={`${extra.preview}_${idx}`}
                    className="relative h-16 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center p-1"
                  >
                    <img
                      src={extra.preview}
                      alt={`Foto extra ${idx + 2}`}
                      className="h-full w-full object-cover rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoverFotoExtra(idx)}
                      aria-label={`Remover foto ${idx + 2}`}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center hover:bg-rose-200 cursor-pointer"
                    >
                      <LucideIcons.X size={11} strokeWidth={2.5} />
                    </button>
                  </div>
                ))}

                {novoProdImagensExtras.length < 2 && (
                  <label className="h-16 rounded-xl border border-dashed border-slate-300 bg-slate-50/50 hover:border-emerald-500 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 cursor-pointer">
                    <LucideIcons.ImagePlus size={14} className="text-emerald-700" />
                    <span>Foto {novoProdImagensExtras.length + 2}</span>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/png, image/jpeg, image/jpg, image/webp"
                      onChange={handleAdicionarFotoExtra}
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Área de Preparo (Bar ou Cozinha) */}
            <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-800">
                  Área de preparo *
                </label>
                <span className="text-xs font-medium text-slate-400">
                  Destino do pedido
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-white p-1 rounded-xl border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setNovoProdSetor('bar')}
                  aria-pressed={novoProdSetor === 'bar'}
                  className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    novoProdSetor === 'bar'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <LucideIcons.Beer size={15} />
                  <span>Bar</span>
                </button>

                <button
                  type="button"
                  onClick={() => setNovoProdSetor('cozinha')}
                  aria-pressed={novoProdSetor === 'cozinha'}
                  className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    novoProdSetor === 'cozinha'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <LucideIcons.ChefHat size={15} />
                  <span>Cozinha</span>
                </button>
              </div>

              <p className="text-xs text-slate-500 leading-snug">
                Define se o item aparece no filtro{' '}
                <strong className="font-semibold text-slate-700">
                  {novoProdSetor === 'bar' ? 'Bar' : 'Cozinha'}
                </strong>{' '}
                ao sair um pedido na comanda.
              </p>
            </div>

            {/* Toggle Ativo no Cardápio */}
            <div className="flex items-center justify-between bg-slate-50 px-3.5 py-3 rounded-2xl border border-slate-200/80">
              <div className="min-w-0 pr-3">
                <p className="text-xs font-semibold text-slate-800">Exibir no cardápio</p>
                <p className="text-xs text-slate-400 truncate">
                  Disponível para lançamento nas comandas
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={novoProdAtivo}
                onClick={() => setNovoProdAtivo(!novoProdAtivo)}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                  novoProdAtivo ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`bg-white w-5 h-5 rounded-full shadow-xs transform transition-transform ${
                    novoProdAtivo ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Coluna Direita (Desktop): Nome, Descrição, Categoria, Rendimento, Promoção */}
          <div className="md:col-span-7 space-y-3.5">
            {/* Nome do Produto */}
            <div>
              <label className="text-xs font-medium text-slate-600 block mb-1.5">
                Nome do produto *
              </label>
              <input
                type="text"
                value={novoProdNome}
                onChange={(e) => setNovoProdNome(e.target.value)}
                placeholder="Ex: Peixe na Brasa (2 Pessoas)"
                className="w-full h-11 bg-slate-50 px-3.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white font-semibold uppercase text-slate-800 text-sm transition-all"
              />
            </div>

            {/* Descrição do Produto (Cardápio Digital) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="estoque-prod-descricao" className="text-xs font-medium text-slate-600">
                  Descrição do produto (Cardápio Digital)
                </label>
                <span className="text-xs text-slate-400 tabular-nums">
                  {novoProdDescricao.length}/400
                </span>
              </div>
              <textarea
                id="estoque-prod-descricao"
                rows={3}
                maxLength={400}
                value={novoProdDescricao}
                onChange={(e) => setNovoProdDescricao(e.target.value)}
                placeholder="Descreva ingredientes, acompanhamentos, ponto de preparo ou diferenciais para o cliente..."
                className="w-full bg-slate-50 p-3 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white text-sm text-slate-800 placeholder:text-slate-400 transition-all resize-none"
              />
            </div>

            {/* Categoria e Tamanho */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1.5">
                  Categoria *
                </label>
                <select
                  value={
                    categorias.find(
                      (c) => c.nome.trim().toUpperCase() === novoProdCat.trim().toUpperCase()
                    )?.nome ?? novoProdCat
                  }
                  onChange={(e) => setNovoProdCat(e.target.value)}
                  className="w-full h-11 bg-slate-50 px-3 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white text-xs font-medium uppercase text-slate-800 transition-all"
                >
                  {categorias.length === 0 && (
                    <option value="" disabled>
                      Crie uma categoria
                    </option>
                  )}
                  {categorias.map((cat) => (
                    <option key={cat.id} value={cat.nome}>
                      {cat.nome.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1.5">
                  Tamanho / Tipo
                </label>
                <input
                  type="text"
                  value={novoProdSubCat}
                  onChange={(e) => setNovoProdSubCat(e.target.value)}
                  placeholder="Ex: 600ML, 2 PESSOAS"
                  className="w-full h-11 bg-slate-50 px-3.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white font-medium uppercase text-xs text-slate-800 transition-all"
                />
              </div>
            </div>

            {/* Rendimento e Selo de Destaque */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="estoque-serve-pessoas" className="text-xs font-medium text-slate-600 block mb-1.5">
                  Serve quantas pessoas?
                </label>
                <select
                  id="estoque-serve-pessoas"
                  value={novoProdServePessoas}
                  onChange={(e) => setNovoProdServePessoas(e.target.value)}
                  className="w-full h-11 bg-slate-50 px-3 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white text-xs font-medium text-slate-800 transition-all"
                >
                  <option value="">Não informar</option>
                  <option value="1">Individual (1 pessoa)</option>
                  <option value="2">Serve 2 pessoas</option>
                  <option value="3">Serve 3 pessoas</option>
                  <option value="4">Serve 4 pessoas</option>
                  <option value="6">Serve 6+ pessoas</option>
                </select>
              </div>

              <div>
                <label htmlFor="estoque-destaque-tag" className="text-xs font-medium text-slate-600 block mb-1.5">
                  Selo de destaque
                </label>
                <select
                  id="estoque-destaque-tag"
                  value={novoProdDestaqueTag}
                  onChange={(e) => setNovoProdDestaqueTag(e.target.value)}
                  className="w-full h-11 bg-slate-50 px-3 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white text-xs font-medium text-slate-800 transition-all"
                >
                  <option value="">Sem selo</option>
                  <option value="Mais pedido">Mais pedido</option>
                  <option value="Sugestão da Casa">Sugestão da Casa</option>
                  <option value="Novidade">Novidade</option>
                  <option value="Especial Praia">Especial Praia</option>
                </select>
              </div>
            </div>

            {/* Preço de Venda e Custo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1.5">
                  Preço de venda *
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                    R$
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={novoProdVenda}
                    onChange={(e) => setNovoProdVenda(e.target.value)}
                    className="w-full h-11 bg-slate-50 pl-9 pr-3.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white font-semibold text-sm text-emerald-700 transition-all tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600 block mb-1.5">
                  Custo unitário
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                    R$
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={novoProdCusto}
                    onChange={(e) => setNovoProdCusto(e.target.value)}
                    className="w-full h-11 bg-slate-50 pl-9 pr-3.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white font-medium text-sm text-slate-700 transition-all tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Promoção ativa no cardápio */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <LucideIcons.Tag size={15} className="text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800">
                      Promoção ativa no cardápio
                    </p>
                    <p className="text-xs text-slate-400 truncate">
                      Exibe preço antigo riscado e selo de desconto
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={novoProdEmPromocao}
                  onClick={() => setNovoProdEmPromocao((prev) => !prev)}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                    novoProdEmPromocao ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <div
                    className={`bg-white w-5 h-5 rounded-full shadow-xs transform transition-transform ${
                      novoProdEmPromocao ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className={`qr-collapse ${novoProdEmPromocao ? 'qr-collapse-open' : ''}`}>
                <div className="qr-collapse-inner">
                  {novoProdEmPromocao && (() => {
                    const vendaNum = parseFloat(novoProdVenda.replace(',', '.')) || 0;
                    const origNum = parseFloat(novoProdPrecoOriginal.replace(',', '.')) || 0;
                    const valido = origNum > vendaNum && vendaNum > 0;
                    const pct = valido ? Math.max(1, Math.round(((origNum - vendaNum) / origNum) * 100)) : 0;

                    return (
                      <div className="pt-2 border-t border-slate-200/70 space-y-2">
                        <label className="text-xs font-medium text-slate-600 block">
                          Preço original sem desconto (De R$)
                        </label>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <div className="relative flex-1 min-w-36">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
                              R$
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0,00"
                              value={novoProdPrecoOriginal}
                              onChange={(e) => setNovoProdPrecoOriginal(e.target.value)}
                              className="w-full h-10 bg-white pl-9 pr-3.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 font-semibold text-sm text-slate-700 transition-all tabular-nums"
                            />
                          </div>

                          {valido && (
                            <span className="px-2.5 py-1 rounded-full bg-emerald-100 border border-emerald-200 text-xs font-semibold text-emerald-800 tabular-nums">
                              -{pct}% OFF · Economia de {formatarMoeda(origNum - vendaNum)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Indicador de Margem Estimada */}
            {(() => {
              const vendaNum = parseFloat(novoProdVenda.replace(',', '.')) || 0;
              const custoNum = parseFloat(novoProdCusto.replace(',', '.')) || 0;
              if (vendaNum <= 0) return null;
              const lucro = vendaNum - custoNum;
              const margemPct = vendaNum > 0 ? Math.round((lucro / vendaNum) * 100) : 0;
              return (
                <div className="bg-slate-50 border border-slate-200/80 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500 font-medium flex items-center gap-1.5">
                    <LucideIcons.TrendingUp size={14} className="text-emerald-600" />
                    <span>Lucro bruto unitário</span>
                  </span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className={`font-semibold ${lucro >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {formatarMoeda(lucro)}
                    </span>
                    {custoNum > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          margemPct >= 0
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                            : 'bg-rose-50 text-rose-700 border border-rose-200/70'
                        }`}
                      >
                        {margemPct}% margem
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </ModalBase>

      {/* ========================================================= */}
      {/* MODAL: DETALHES DO PRODUTO E AÇÕES RÁPIDAS DE ESTOQUE     */}
      {/* ========================================================= */}
      {produtoDetalhe && !modalEntradaAberto && !modalInventarioAberto && !modalNovoProduto && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-3 sm:p-5 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200 font-sans">
          <div className="absolute inset-0" onClick={() => setProdutoDetalhe(null)} />
          <div className="bg-white rounded-3xl w-full max-w-[92vw] sm:max-w-md md:max-w-lg max-h-[85dvh] shadow-2xl border border-slate-200 relative animate-in zoom-in-95 duration-200 flex flex-col overflow-hidden">
            {/* Cabeçalho do produto */}
            <div className="p-4 sm:p-5 pb-3.5 sm:pb-4 flex items-center gap-3.5 border-b border-slate-100 shrink-0">
              {produtoDetalhe.imagem_url ? (
                <img
                  src={produtoDetalhe.imagem_url}
                  alt={produtoDetalhe.nome}
                  className="w-14 h-14 rounded-2xl object-cover border border-slate-200/80 bg-slate-50 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-slate-100/80 border border-slate-200/60 flex items-center justify-center shrink-0 text-slate-500">
                  {renderizarIconeDinamicamente(produtoDetalhe.categoria, '', 24)}
                </div>
              )}

              <div className="min-w-0 flex-1 pr-7">
                <h3 className="text-base font-bold text-slate-900 leading-tight uppercase truncate">
                  {produtoDetalhe.nome}
                </h3>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                      produtoDetalhe.ativo !== false
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        produtoDetalhe.ativo !== false ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                    <span>{produtoDetalhe.ativo !== false ? 'Ativo' : 'Oculto'}</span>
                  </span>
                  {(() => {
                    const setorDetalhe = resolverSetorProduto(produtoDetalhe, categorias);
                    return (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full uppercase ${
                          setorDetalhe === 'bar'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                            : 'bg-amber-50 text-amber-700 border border-amber-200/80'
                        }`}
                      >
                        {setorDetalhe === 'bar' ? (
                          <LucideIcons.Beer size={11} />
                        ) : (
                          <LucideIcons.ChefHat size={11} />
                        )}
                        <span>{setorDetalhe === 'bar' ? 'Bar' : 'Cozinha'}</span>
                      </span>
                    );
                  })()}
                  <span className="text-xs text-slate-400 uppercase truncate">
                    {produtoDetalhe.categoria}
                    {produtoDetalhe.subcategoria ? ` • ${produtoDetalhe.subcategoria}` : ''}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setProdutoDetalhe(null)}
                aria-label="Fechar"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0 self-start"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
              {produtoDetalhe.descricao && produtoDetalhe.descricao.trim() !== '' && (
                <div className="rounded-2xl bg-slate-50/80 border border-slate-200/70 p-3 space-y-1">
                  <span className="text-xs font-semibold text-slate-500 block">
                    Descrição no cardápio
                  </span>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {produtoDetalhe.descricao}
                  </p>
                </div>
              )}

              {/* Resumo unificado de Estoque e Preço */}
              <div className="bg-slate-50 rounded-2xl border border-slate-200/80 grid grid-cols-2 divide-x divide-slate-200/80">
                <div className="p-3.5">
                  <span className="text-xs font-medium text-slate-500 block">Estoque atual</span>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span
                      className={`text-2xl font-bold tabular-nums leading-none ${
                        (produtoDetalhe.estoque || 0) <= 0 && produtoDetalhe.ativo !== false
                          ? 'text-rose-600'
                          : (produtoDetalhe.estoque || 0) <= 10 && produtoDetalhe.ativo !== false
                            ? 'text-amber-600'
                            : 'text-slate-900'
                      }`}
                    >
                      {produtoDetalhe.estoque || 0}
                    </span>
                    <span className="text-xs font-medium text-slate-400">un</span>
                  </div>
                </div>

                <div className="p-3.5">
                  <span className="text-xs font-medium text-slate-500 block">Preço de venda</span>
                  <span className="text-xl font-bold text-emerald-700 tabular-nums leading-none block mt-1">
                    {formatarMoeda(produtoDetalhe.preco)}
                  </span>
                  {typeof produtoDetalhe.precoCusto === 'number' && produtoDetalhe.precoCusto > 0 && (
                    <span className="text-xs text-slate-400 tabular-nums block mt-1">
                      Custo {formatarMoeda(produtoDetalhe.precoCusto)}
                    </span>
                  )}
                </div>
              </div>

              {/* Ações rápidas de movimentação */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setQtdForm('');
                    setCustoDigitado(
                      produtoDetalhe.precoCusto ? produtoDetalhe.precoCusto.toString() : ''
                    );
                    setModalEntradaAberto(true);
                  }}
                  className="h-10 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl text-xs transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LucideIcons.PackagePlus size={15} />
                  <span>Lançar compra</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setQtdForm(String(produtoDetalhe.estoque || 0));
                    setModalInventarioAberto(true);
                  }}
                  className="h-10 bg-slate-100 hover:bg-slate-200/80 text-slate-800 font-semibold rounded-xl text-xs transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LucideIcons.Scale size={15} className="text-amber-600" />
                  <span>Ajustar saldo</span>
                </button>
              </div>

              {/* Menu limpo de gerenciamento */}
              <div className="rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100 overflow-hidden">
                <button
                  type="button"
                  onClick={() => abrirModalEditarProduto(produtoDetalhe)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-700">
                    <LucideIcons.Pencil size={14} className="text-slate-400" />
                    <span>Editar dados do produto</span>
                  </span>
                  <LucideIcons.ChevronRight size={14} className="text-slate-300" />
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleStatus(produtoDetalhe.id)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-700">
                    {produtoDetalhe.ativo !== false ? (
                      <>
                        <LucideIcons.EyeOff size={14} className="text-slate-400" />
                        <span>Ocultar no cardápio</span>
                      </>
                    ) : (
                      <>
                        <LucideIcons.Eye size={14} className="text-emerald-600" />
                        <span>Reativar no cardápio</span>
                      </>
                    )}
                  </span>
                  <LucideIcons.ChevronRight size={14} className="text-slate-300" />
                </button>

                <button
                  type="button"
                  onClick={() => handleExcluirProduto(produtoDetalhe.id)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-rose-50/60 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5 text-xs font-medium text-rose-600">
                    <LucideIcons.Trash2 size={14} />
                    <span>Excluir produto</span>
                  </span>
                  <LucideIcons.ChevronRight size={14} className="text-rose-300" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: LANÇAR COMPRA OU AJUSTAR BALANÇO                   */}
      {/* ========================================================= */}
      {(modalEntradaAberto || modalInventarioAberto) && produtoDetalhe && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3.5 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 font-sans">
          <div
            className="absolute inset-0"
            onClick={() => !carregandoAcaoEstoque && fecharModaisEstoque()}
          />
          <div className="bg-white rounded-3xl p-5 sm:p-6 w-full max-w-[92vw] sm:max-w-md max-h-[85dvh] overflow-y-auto shadow-2xl border border-slate-200 relative animate-in zoom-in-95 duration-200">
            <div className="text-center mb-5">
              <h3 className="text-base font-bold tracking-tight text-slate-900">
                {modalEntradaAberto ? 'Lançar compra' : 'Ajuste de balanço'}
              </h3>
              <span className="mt-1.5 text-xs font-semibold uppercase text-emerald-800 bg-emerald-50 py-1 px-3 rounded-full inline-block border border-emerald-100 max-w-full truncate">
                {produtoDetalhe.nome}
              </span>
            </div>

            <div className="space-y-4">
              {modalEntradaAberto ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-500 block mb-1.5 text-center">
                      Qtd adicionada *
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      autoFocus
                      placeholder="Ex: 24"
                      value={qtdForm}
                      onChange={e => setQtdForm(e.target.value)}
                      className="w-full h-12 bg-slate-50 px-3 rounded-2xl border border-slate-200 text-center font-bold text-lg text-slate-800 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white transition-all tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-500 block mb-1.5 text-center">
                      Custo unit. (R$)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={custoDigitado}
                      onChange={e => setCustoDigitado(e.target.value)}
                      placeholder="0,00"
                      className="w-full h-12 bg-slate-50 px-3 rounded-2xl border border-slate-200 text-center font-semibold text-lg text-slate-800 outline-none focus:ring-2 focus:ring-emerald-100 focus:border-emerald-600 focus:bg-white transition-all tabular-nums"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="text-xs font-medium text-slate-500 text-center block mb-2">
                    Quantidade real na prateleira (Atual: {produtoDetalhe.estoque || 0} un)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    autoFocus
                    placeholder={`Atual: ${produtoDetalhe.estoque || 0}`}
                    value={qtdForm}
                    onChange={e => setQtdForm(e.target.value)}
                    className="w-full h-14 bg-slate-50 px-4 rounded-2xl border border-slate-200 text-center font-bold text-2xl text-slate-900 outline-none focus:ring-2 focus:ring-amber-100 focus:border-amber-500 focus:bg-white transition-all tabular-nums"
                  />
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={fecharModaisEstoque}
                  disabled={carregandoAcaoEstoque}
                  className="flex-1 h-11 bg-slate-100 text-slate-600 hover:bg-slate-200 font-semibold rounded-2xl text-xs transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={carregandoAcaoEstoque}
                  onClick={modalEntradaAberto ? handleConfirmarEntrada : handleConfirmarInventario}
                  className={`flex-1 h-11 text-white font-semibold rounded-2xl text-xs transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5 ${
                    modalEntradaAberto
                      ? 'bg-emerald-700 hover:bg-emerald-800'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {carregandoAcaoEstoque ? (
                    <LucideIcons.Loader2 size={15} className="animate-spin" />
                  ) : (
                    <span>Confirmar</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ModalConfirmacao {...modalConfirmacao} onCancelar={fecharConfirmacao} />
      <ModalNotaCompraEstoque
        aberto={modalNotaCompraAberto}
        onFechar={() => setModalNotaCompraAberto(false)}
        onSucesso={(msg) => mostrarToast(msg, 'sucesso')}
      />
    </div>
  );
}
