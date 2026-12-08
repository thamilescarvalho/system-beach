// src/pages/Painel.tsx
import { useState, useContext, useEffect, useRef } from 'react';
import { AppContext, NOME_PADRAO_SISTEMA } from '../context/AppContext';
import { Header } from '../components/Header';
import { ModalBase } from '../components/ModalBase';
import { obterDataLocalYYYYMMDD } from '../components/financeiro/financeiroUtils';
import { imprimirCupomTermico } from '../utils/impressoraTermica';
import { extrairInfoComandaCliente, formatarIdentificacaoLocal } from '../utils/comandasUtils';
import { temPermissaoModulo } from '../utils/permissoes';
import type { VendaFechada, PagamentoGarcom } from '../types';
import * as LucideIcons from '../utils/lucideIcons';

function BotaoValesRedondo5D({
  temAgendado,
  onClick
}: {
  temAgendado: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Vales e Recebimentos"
      aria-label="Vales e Recebimentos"
      className="group relative w-9 h-9 rounded-full bg-white hover:bg-emerald-50/70 border border-slate-200/90 hover:border-emerald-300 shadow-2xs hover:shadow-sm hover:-translate-y-0.5 active:scale-95 transition-all duration-200 flex items-center justify-center shrink-0 cursor-pointer"
    >
      <svg
        viewBox="0 0 36 36"
        aria-hidden="true"
        className="w-7 h-7 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-6"
        fill="none"
      >
        {/* Anel orbital 5D sutil */}
        <circle
          cx="18"
          cy="18"
          r="15"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="6 4"
          className="text-slate-300 group-hover:text-emerald-400 transition-colors"
        />
        {/* Disco interno com profundidade isométrica */}
        <circle
          cx="18"
          cy="18"
          r="10.5"
          stroke="currentColor"
          strokeWidth="1.2"
          className="text-slate-400/70 group-hover:text-emerald-500/80 transition-colors"
        />
        {/* Símbolo monetário vetorial minimalista */}
        <path
          d="M18 12.5v11M20.6 15c0-1.1-1.2-1.8-2.6-1.8s-2.6.7-2.6 1.8c0 2.5 5.2 1.2 5.2 3.8 0 1.2-1.2 2-2.6 2s-2.6-.7-2.6-1.9"
          stroke="currentColor"
          strokeWidth="1.55"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-slate-600 group-hover:text-emerald-700 transition-colors"
        />
      </svg>

      {temAgendado && (
        <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white animate-pulse" />
      )}
    </button>
  );
}

export function Painel() {
  const contexto = useContext(AppContext);

  // ESTADOS DE DATA E VISIBILIDADE
  const dataHoje = obterDataLocalYYYYMMDD();
  const [dataInicio, setDataInicio] = useState(dataHoje);
  const [dataFim, setDataFim] = useState(dataHoje);
  const [periodoPreset, setPeriodoPreset] = useState<'hoje' | 'ontem' | '7dias' | 'custom'>('hoje');
  const [mostrarDatasCustom, setMostrarDatasCustom] = useState(false);
  const [vendaSelecionada, setVendaSelecionada] = useState<VendaFechada | null>(null);
  const [mostrarValores, setMostrarValores] = useState(true);

  // ESTADOS DA PESQUISA DISCRETA NO EXTRATO
  const [pesquisa, setPesquisa] = useState('');
  const [mostrarPesquisa, setMostrarPesquisa] = useState(false);
  const inputPesquisaRef = useRef<HTMLInputElement>(null);

  // ESTADOS DOS MODAIS
  const [modalPagamentosAberto, setModalPagamentosAberto] = useState(false);
  const [modalRecebimentosAberto, setModalRecebimentosAberto] = useState(false);

  const primeiroDiaDoMes = `${dataHoje.slice(0, 7)}-01`;
  const [modalDataInicio, setModalDataInicio] = useState(primeiroDiaDoMes);
  const [modalDataFim, setModalDataFim] = useState(dataHoje);

  // DADOS DO CONTEXTO (SUPABASE)
  const historico = contexto?.historicoVendas || [];
  const garcomLogado = contexto?.garcomLogado;
  const todosPagamentos = contexto?.historicoPagamentos || [];
  const dadosEmpresa = contexto?.dadosEmpresa;

  // FILTRAGEM DAS VENDAS PARA O EXTRATO DO PAINEL
  const podeVerTodos =
    garcomLogado?.cargo === 'admin' ||
    garcomLogado?.cargo === 'super_admin' ||
    (Boolean(contexto?.moduloContratado('financeiro')) && temPermissaoModulo(garcomLogado, 'financeiro'));

  const vendasFiltradas = historico.filter((venda) => {
    const dataVenda = obterDataLocalYYYYMMDD(venda.dataFechamento);
    const dataValida = dataVenda >= dataInicio && dataVenda <= dataFim;
    const privacidadeValida = podeVerTodos ? true : venda.garcomNome === garcomLogado?.nome;

    const termo = pesquisa.trim().toLowerCase();
    const pesquisaValida =
      termo === '' ||
      venda.numeroMesa.toString().includes(termo) ||
      (venda.nomeCliente?.toLowerCase() || '').includes(termo) ||
      venda.total.toString().includes(termo);

    return dataValida && privacidadeValida && pesquisaValida;
  });

  const vendasValidas = vendasFiltradas.filter((v) => v.status !== 'cancelada');
  const faturamentoTotal = vendasValidas.reduce((total, venda) => total + venda.total, 0);

  // VALES E REPASSES (SUPABASE)
  const recebimentosReal = todosPagamentos.filter((pagamento: PagamentoGarcom) => {
    const pertenceAoUsuario = podeVerTodos
      ? true
      : pagamento.garcomId === garcomLogado?.id || pagamento.garcomNome === garcomLogado?.nome;

    const dataPagamento = pagamento.data.split('T')[0];
    const dataValida = dataPagamento >= modalDataInicio && dataPagamento <= modalDataFim;

    return pertenceAoUsuario && dataValida;
  });

  const recebimentosPagos = recebimentosReal.filter((r) => r.status === 'pago');
  const recebimentosAgendados = recebimentosReal.filter((r) => r.status === 'agendado');

  const totalModalPago = recebimentosPagos.reduce((acc, r) => acc + r.valor, 0);
  const totalModalAgendado = recebimentosAgendados.reduce((acc, r) => acc + r.valor, 0);

  // FORMATAÇÕES
  const formatarMoeda = (valor: number) =>
    valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const formatarHora = (isoString: string) =>
    new Date(isoString).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const formatarDataBR = (isoString: string) => {
    if (!isoString) return '';
    const partes = isoString.split('T')[0].split('-');
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  };

  useEffect(() => {
    if (mostrarPesquisa && inputPesquisaRef.current) {
      inputPesquisaRef.current.focus();
    }
  }, [mostrarPesquisa]);

  // IMPRESSÃO DE CUPOM
  const handleImprimirCupomVenda = async (venda: VendaFechada) => {
    const itensNormais = venda.itens.filter(
      (i) =>
        !i.produto.nome.toLowerCase().includes('guarda-sol') &&
        !i.produto.nome.toLowerCase().includes('guarda sol') &&
        i.id !== 'taxa-servico-10'
    );
    const itensTaxa = venda.itens.filter(
      (i) =>
        i.produto.nome.toLowerCase().includes('guarda-sol') ||
        i.produto.nome.toLowerCase().includes('guarda sol') ||
        i.id === 'taxa-servico-10'
    );

    const subtotalItens = (itensNormais.length > 0 ? itensNormais : venda.itens).reduce(
      (acc, item) => acc + item.produto.preco * item.quantidade,
      0
    );
    const taxaGuardaSol = itensTaxa.reduce(
      (acc, item) => acc + item.produto.preco * item.quantidade,
      0
    );
    const somaBruta = subtotalItens + taxaGuardaSol;
    const descontoCalculado = somaBruta > venda.total ? somaBruta - venda.total : 0;

    const infoComandaVenda = extrairInfoComandaCliente(venda.nomeCliente);

    await imprimirCupomTermico({
      nomeEstabelecimento:
        dadosEmpresa?.nome_exibicao || dadosEmpresa?.nome_fantasia || NOME_PADRAO_SISTEMA,
      documentoEstabelecimento: dadosEmpresa?.documento || undefined,
      telefoneEstabelecimento: dadosEmpresa?.telefone || undefined,
      numeroMesa: venda.numeroMesa,
      numeroComanda: infoComandaVenda.numeroComanda,
      nomeCliente: infoComandaVenda.nomeClienteLimpo || 'Consumidor',
      garcomNome: venda.garcomNome || garcomLogado?.nome || 'Equipe',
      itens: itensNormais.length > 0 ? itensNormais : venda.itens,
      subtotal: subtotalItens,
      taxaGuardaSol,
      desconto: descontoCalculado,
      totalFinal: venda.total,
      pagamentos: venda.pagamentos || [],
      dataHora: `${formatarDataBR(venda.dataFechamento)} às ${formatarHora(venda.dataFechamento)}`,
      codigoVenda: venda.id,
      statusCancelada: venda.status === 'cancelada',
      motivoCancelamento: venda.motivoCancelamento
    });
  };

  // RESUMO POR MÉTODOS DE PAGAMENTO RECEBIDOS NO PERÍODO
  const resumoMetodos = vendasValidas.reduce(
    (acc, venda) => {
      if (venda.pagamentos && venda.pagamentos.length > 0) {
        venda.pagamentos.forEach((pg) => {
          const met = pg.metodo;
          if (met === 'PIX') {
            acc.pix += pg.valor;
            acc.qtdPix += 1;
          } else if (met === 'Crédito') {
            acc.credito += pg.valor;
            acc.qtdCredito += 1;
          } else if (met === 'Débito') {
            acc.debito += pg.valor;
            acc.qtdDebito += 1;
          } else if (met === 'Dinheiro') {
            acc.dinheiro += pg.valor;
            acc.qtdDinheiro += 1;
          } else {
            acc.outros += pg.valor;
          }
        });
      } else {
        acc.outros += venda.total;
      }
      return acc;
    },
    {
      pix: 0,
      credito: 0,
      debito: 0,
      dinheiro: 0,
      outros: 0,
      qtdPix: 0,
      qtdCredito: 0,
      qtdDebito: 0,
      qtdDinheiro: 0
    }
  );

  const setFiltroPeriodo = (tipo: 'hoje' | 'ontem' | '7dias') => {
    const strHoje = obterDataLocalYYYYMMDD();

    if (tipo === 'hoje') {
      setDataInicio(strHoje);
      setDataFim(strHoje);
      setPeriodoPreset('hoje');
      setMostrarDatasCustom(false);
    } else if (tipo === 'ontem') {
      const ontem = new Date();
      ontem.setDate(ontem.getDate() - 1);
      const strOntem = obterDataLocalYYYYMMDD(ontem);
      setDataInicio(strOntem);
      setDataFim(strOntem);
      setPeriodoPreset('ontem');
      setMostrarDatasCustom(false);
    } else if (tipo === '7dias') {
      const seteDiasAtras = new Date();
      seteDiasAtras.setDate(seteDiasAtras.getDate() - 6);
      setDataInicio(obterDataLocalYYYYMMDD(seteDiasAtras));
      setDataFim(strHoje);
      setPeriodoPreset('7dias');
      setMostrarDatasCustom(false);
    }
  };

  const labelPeriodoPagamentos =
    dataInicio === dataFim
      ? formatarDataBR(dataInicio)
      : `${formatarDataBR(dataInicio)} – ${formatarDataBR(dataFim)}`;

  const vendaInfoCupom = vendaSelecionada
    ? {
        local: formatarIdentificacaoLocal(vendaSelecionada.numeroMesa),
        comanda: extrairInfoComandaCliente(vendaSelecionada.nomeCliente)
      }
    : null;

  const buscaExpandida = mostrarPesquisa || pesquisa.length > 0;

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-100/80 font-sans flex flex-col relative antialiased text-slate-800 pb-24 md:pb-12 md:pl-18">
      <div className="print:hidden">
        <Header />

        <main className="w-full max-w-4xl mx-auto px-4 sm:px-6 md:px-8 pt-22 sm:pt-24 md:pt-24">
          {/* BARRA SUPERIOR: PÍLULAS DE PERÍODO + BOTÃO REDONDO 5D DE VALES */}
          <div className="mb-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-nowrap">
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide flex-nowrap min-w-0">
                <button
                  type="button"
                  onClick={() => setFiltroPeriodo('hoje')}
                  className={`h-8 px-3 rounded-full text-xs font-medium leading-none whitespace-nowrap inline-flex items-center justify-center border transition-all cursor-pointer shrink-0 ${
                    periodoPreset === 'hoje'
                      ? 'bg-emerald-800 border-emerald-800 text-white shadow-2xs'
                      : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200/80 shadow-2xs'
                  }`}
                >
                  Hoje
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroPeriodo('ontem')}
                  className={`h-8 px-3 rounded-full text-xs font-medium leading-none whitespace-nowrap inline-flex items-center justify-center border transition-all cursor-pointer shrink-0 ${
                    periodoPreset === 'ontem'
                      ? 'bg-emerald-800 border-emerald-800 text-white shadow-2xs'
                      : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200/80 shadow-2xs'
                  }`}
                >
                  Ontem
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroPeriodo('7dias')}
                  className={`h-8 px-3 rounded-full text-xs font-medium leading-none whitespace-nowrap inline-flex items-center justify-center border transition-all cursor-pointer shrink-0 ${
                    periodoPreset === '7dias'
                      ? 'bg-emerald-800 border-emerald-800 text-white shadow-2xs'
                      : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200/80 shadow-2xs'
                  }`}
                >
                  7 dias
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setMostrarDatasCustom((v) => !v)}
                  aria-label="Selecionar período personalizado"
                  className={`h-8 px-2.5 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-medium leading-none whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                    mostrarDatasCustom || periodoPreset === 'custom'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200/80 shadow-2xs'
                  }`}
                >
                  <LucideIcons.CalendarDays size={13} className="shrink-0" />
                  {periodoPreset === 'custom' && (
                    <span className="tabular-nums whitespace-nowrap">
                      {formatarDataBR(dataInicio).slice(0, 5)}–{formatarDataBR(dataFim).slice(0, 5)}
                    </span>
                  )}
                </button>

                <BotaoValesRedondo5D
                  temAgendado={totalModalAgendado > 0}
                  onClick={() => setModalRecebimentosAberto(true)}
                />
              </div>
            </div>

            {mostrarDatasCustom && (
              <div className="grid grid-cols-2 gap-3 p-3 bg-white/90 border border-slate-200/80 rounded-4xl shadow-2xs animate-in fade-in slide-in-from-top-1 duration-150">
                <label className="h-8 px-4 rounded-full bg-slate-50 border border-slate-200/70 flex items-center gap-1.5 min-w-0 whitespace-nowrap cursor-pointer">
                  <span className="text-[14px] font-medium text-slate-400 shrink-0">De</span>
                  <input
                    type="date"
                    value={dataInicio}
                    max={dataHoje}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setDataInicio(e.target.value);
                      setPeriodoPreset('custom');
                    }}
                    className="w-full min-w-0 bg-transparent text-slate-500 text-[11px] font-sans tabular-nums outline-none cursor-pointer"
                  />
                </label>

                <label className="h-8 px-4 rounded-4xl bg-slate-50 border border-slate-200/70 flex items-center gap-1.5 min-w-0 whitespace-nowrap cursor-pointer">
                  <span className="text-[14px] font-medium text-slate-400 shrink-0">Até</span>
                  <input
                    type="date"
                    value={dataFim}
                    max={dataHoje}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setDataFim(e.target.value);
                      setPeriodoPreset('custom');
                    }}
                    className="w-full min-w-0 bg-transparent text-slate-500 text-[11px] font-sans tabular-nums outline-none cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>

          {/* CARD: VENDAS CONCLUÍDAS */}
          <div className="relative overflow-hidden rounded-3xl sm:rounded-4xl bg-linear-to-br from-emerald-700 via-emerald-800 to-emerald-950 text-white p-5 sm:p-6 shadow-lg shadow-emerald-950/15 border border-emerald-600/30 mb-6">
            <div className="absolute -top-12 -right-12 w-64 h-64 rounded-full pointer-events-none bg-radial from-emerald-400/20 to-transparent blur-2xl" />
            <div className="absolute -bottom-12 -left-10 w-52 h-52 rounded-full pointer-events-none bg-radial from-teal-400/15 to-transparent blur-2xl" />

            <div className="relative z-10 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
                  <span className="text-xs font-medium uppercase tracking-wider text-emerald-100">
                    Vendas Concluídas
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setMostrarValores(!mostrarValores)}
                  aria-label={mostrarValores ? 'Ocultar valores' : 'Mostrar valores'}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 text-emerald-100 hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95"
                >
                  {mostrarValores ? (
                    <LucideIcons.EyeOff size={15} strokeWidth={1.8} />
                  ) : (
                    <LucideIcons.Eye size={15} strokeWidth={1.8} />
                  )}
                </button>
              </div>

              <div>
                <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight tabular-nums text-white mt-0.5">
                  {mostrarValores ? formatarMoeda(faturamentoTotal) : 'R$ ••••••'}
                </h2>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                <div className="inline-flex items-center gap-2 text-sm font-normal text-emerald-100">
                  <LucideIcons.CheckCircle2 size={16} className="text-emerald-300 shrink-0" />
                  <span className="tabular-nums">
                    {vendasValidas.length} {vendasValidas.length === 1 ? 'comanda' : 'comandas'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setModalPagamentosAberto(true)}
                  className="h-7 px-3 uppercase rounded-full bg-white/12 hover:bg-white/20 border border-white/15 text-xs font-medium text-white flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shrink-0 whitespace-nowrap"
                >
                  <LucideIcons.PieChart size={12} strokeWidth={2} />
                  <span>Recebidos</span>
                </button>
              </div>
            </div>
          </div>

          {/* EXTRATO DE COMANDAS COM LUPA DISCRETA SLATE EXPANSÍVEL */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1 min-h-9">
              <div
                className={`items-center gap-2 min-w-0 ${buscaExpandida ? 'hidden sm:flex' : 'flex'}`}
              >
                <h3 className="text-xs font-medium uppercase tracking-wider text-slate-500 whitespace-nowrap">
                  Extrato de Comandas
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-xs font-medium tabular-nums whitespace-nowrap">
                  {vendasFiltradas.length}
                </span>
              </div>

              {!buscaExpandida ? (
                <button
                  type="button"
                  onClick={() => setMostrarPesquisa(true)}
                  title="Buscar no extrato"
                  aria-label="Buscar no extrato"
                  className="w-8 h-8 rounded-full text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer shrink-0"
                >
                  <LucideIcons.Search size={15} strokeWidth={1.9} />
                </button>
              ) : (
                <div className="w-full sm:w-72 relative animate-in fade-in duration-150">
                  <LucideIcons.Search
                    size={14}
                    strokeWidth={1.9}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    ref={inputPesquisaRef}
                    type="text"
                    placeholder="Buscar mesa, cliente ou valor..."
                    value={pesquisa}
                    onChange={(e) => setPesquisa(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setPesquisa('');
                        setMostrarPesquisa(false);
                      }
                    }}
                    onBlur={() => {
                      if (!pesquisa.trim()) setMostrarPesquisa(false);
                    }}
                    className="w-full h-9 pl-9 pr-8 rounded-full bg-white border border-slate-200/90 focus:border-emerald-600 text-xs font-sans text-slate-700 placeholder:text-slate-400 outline-none shadow-2xs transition-all"
                  />
                  <button
                    type="button"
                    aria-label="Fechar busca"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (pesquisa) {
                        setPesquisa('');
                        inputPesquisaRef.current?.focus();
                      } else {
                        setMostrarPesquisa(false);
                      }
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <LucideIcons.X size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* Lista do Extrato */}
            <div className="bg-slate-200/55 border border-slate-200/80 rounded-4xl p-2 space-y-1.5 shadow-2xs">
              {vendasFiltradas.length === 0 ? (
                <div className="py-12 px-4 rounded-4xl bg-white/80 border border-dashed border-slate-200 flex flex-col items-center justify-center text-center">
                  <div className="w-10 h-10 bg-slate-100 border border-slate-200/70 rounded-full flex items-center justify-center mb-2.5 text-slate-400">
                    <LucideIcons.Receipt size={18} strokeWidth={1.3} />
                  </div>
                  <p className="text-xs font-medium text-slate-600">
                    {pesquisa ? 'Nenhuma comanda encontrada' : 'Nenhuma venda registrada'}
                  </p>
                  {pesquisa && (
                    <p className="text-xs text-slate-400 max-w-xs mt-0.5">
                      Tente buscar por outro número de mesa ou cliente.
                    </p>
                  )}
                </div>
              ) : (
                vendasFiltradas.map((venda) => {
                  const isCancelada = venda.status === 'cancelada';
                  const infoLocalVenda = formatarIdentificacaoLocal(venda.numeroMesa);
                  const metodosLista = (venda.pagamentos || []).map((p) => p.metodo);
                  const metodosUnicos = Array.from(new Set(metodosLista));

                  return (
                    <button
                      key={venda.id}
                      type="button"
                      onClick={() => setVendaSelecionada(venda)}
                      className={`group w-full px-3.5 py-3 rounded-4xl border transition-all duration-150 text-left flex items-center justify-between gap-3 cursor-pointer active:scale-98 ${
                        isCancelada
                          ? 'bg-rose-50/60 hover:bg-rose-50 border-rose-200/60 text-slate-500'
                          : 'bg-white/95 hover:bg-white border-transparent hover:border-slate-200/90 shadow-2xs hover:shadow-md text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`min-w-9 h-9 px-2 rounded-full text-xs font-sans flex items-center justify-center shrink-0 tabular-nums shadow-2xs ${
                            isCancelada
                              ? 'bg-rose-100 text-rose-600 border border-rose-200'
                              : infoLocalVenda.isAvulsa
                                ? 'bg-emerald-700 text-white'
                                : 'bg-slate-500 text-white'
                          }`}
                        >
                          {infoLocalVenda.sigla}
                        </span>

                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium truncate ${
                              isCancelada ? 'text-slate-400 line-through' : 'text-slate-800'
                            }`}
                          >
                            {venda.nomeCliente?.trim() || infoLocalVenda.rotulo}
                          </p>
                          <p className="text-xs text-slate-400 truncate flex items-center gap-1.5">
                            <span className="tabular-nums whitespace-nowrap">
                              {formatarDataBR(venda.dataFechamento)} às{' '}
                              {formatarHora(venda.dataFechamento)}
                            </span>
                            {metodosUnicos.length > 0 && (
                              <>
                                <span>•</span>
                                <span className="text-slate-500 truncate">{metodosUnicos.join(', ')}</span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pl-2">
                        <div className="text-right">
                          <span
                            className={`text-sm font-medium tabular-nums block ${
                              isCancelada ? 'text-slate-400 line-through' : 'text-slate-900'
                            }`}
                          >
                            {mostrarValores ? formatarMoeda(venda.total) : 'R$ •••••'}
                          </span>
                          <span
                            className={`text-xs font-medium block ${
                              isCancelada ? 'text-rose-500' : 'text-emerald-600'
                            }`}
                          >
                            {isCancelada ? 'Cancelada' : 'Concluída'}
                          </span>
                        </div>

                        <LucideIcons.ChevronRight
                          size={15}
                          strokeWidth={1.8}
                          className="text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 transition-all"
                        />
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </main>
      </div>

      {/* MODAL 1: FORMAS DE PAGAMENTO RECEBIDAS NO PERÍODO */}
      <ModalBase
        aberto={modalPagamentosAberto}
        onFechar={() => setModalPagamentosAberto(false)}
        titulo="Pagamentos Recebidos"
        subtitulo="Resumo por forma de pagamento"
        icone={<LucideIcons.PieChart size={18} strokeWidth={1.9} />}
        tomIcone="emerald"
        tamanho="md"
        headerExtra={
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-slate-100 border border-slate-200/80 text-xs font-medium text-slate-600 whitespace-nowrap tabular-nums">
              <LucideIcons.CalendarDays size={12} className="text-emerald-700 shrink-0" />
              <span>{labelPeriodoPagamentos}</span>
            </span>
            <span className="text-xs font-medium text-slate-400 whitespace-nowrap tabular-nums">
              {vendasValidas.length} {vendasValidas.length === 1 ? 'venda' : 'vendas'}
            </span>
          </div>
        }
        footer={
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between items-center text-slate-500">
              <span>Ticket médio por venda</span>
              <span className="font-medium text-slate-700 tabular-nums">
                {formatarMoeda(
                  vendasValidas.length > 0 ? faturamentoTotal / vendasValidas.length : 0
                )}
              </span>
            </div>
            <div className="flex justify-between items-center pt-1.5 border-t border-slate-100">
              <span className="font-semibold text-slate-800">Total recebido no período</span>
              <span className="text-base font-bold text-emerald-700 tabular-nums">
                {formatarMoeda(faturamentoTotal)}
              </span>
            </div>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            {
              nome: 'PIX',
              valor: resumoMetodos.pix,
              qtd: resumoMetodos.qtdPix,
              corIcone: 'bg-emerald-50 border-emerald-200/70 text-emerald-600',
              corBarra: 'bg-emerald-500',
              icone: <LucideIcons.QrCode size={17} strokeWidth={1.8} />
            },
            {
              nome: 'Cartão de Crédito',
              valor: resumoMetodos.credito,
              qtd: resumoMetodos.qtdCredito,
              corIcone: 'bg-indigo-50 border-indigo-200/70 text-indigo-600',
              corBarra: 'bg-indigo-500',
              icone: <LucideIcons.CreditCard size={17} strokeWidth={1.8} />
            },
            {
              nome: 'Cartão de Débito',
              valor: resumoMetodos.debito,
              qtd: resumoMetodos.qtdDebito,
              corIcone: 'bg-sky-50 border-sky-200/70 text-sky-600',
              corBarra: 'bg-sky-500',
              icone: <LucideIcons.CreditCard size={17} strokeWidth={1.8} />
            },
            {
              nome: 'Dinheiro em Espécie',
              valor: resumoMetodos.dinheiro,
              qtd: resumoMetodos.qtdDinheiro,
              corIcone: 'bg-amber-50 border-amber-200/70 text-amber-600',
              corBarra: 'bg-amber-500',
              icone: <LucideIcons.Banknote size={17} strokeWidth={1.8} />
            }
          ].map((metodo) => {
            const pct =
              faturamentoTotal > 0 ? Math.min(100, Math.round((metodo.valor / faturamentoTotal) * 100)) : 0;
            return (
              <div
                key={metodo.nome}
                className="bg-slate-50/80 border border-slate-200/70 rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${metodo.corIcone}`}
                    >
                      {metodo.icone}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">{metodo.nome}</p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {metodo.qtd} {metodo.qtd === 1 ? 'recebimento' : 'recebimentos'}
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-semibold text-slate-900 tabular-nums shrink-0">
                    {formatarMoeda(metodo.valor)}
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-slate-200/70 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${metodo.corBarra}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}

          {resumoMetodos.outros > 0 && (
            <div className="sm:col-span-2 bg-slate-50/80 border border-slate-200/70 rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 text-slate-600 flex items-center justify-center shrink-0">
                  <LucideIcons.Wallet size={17} strokeWidth={1.8} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 truncate">Outros / Não especificado</p>
                  <p className="text-xs text-slate-400">Lançamentos sem método discriminado</p>
                </div>
              </div>
              <span className="text-sm font-semibold text-slate-900 tabular-nums shrink-0">
                {formatarMoeda(resumoMetodos.outros)}
              </span>
            </div>
          )}
        </div>
      </ModalBase>

      {/* MODAL 2: VALES E RECEBIMENTOS */}
      <ModalBase
        aberto={modalRecebimentosAberto}
        onFechar={() => setModalRecebimentosAberto(false)}
        titulo="Vales e Recebimentos"
        subtitulo="Extrato de repasses e adiantamentos"
        icone={<LucideIcons.HandCoins size={18} strokeWidth={1.9} />}
        tomIcone="emerald"
        tamanho="md"
        bodyClassName="bg-white space-y-4"
        headerExtra={
          <div className="grid grid-cols-2 gap-2">
            <label className="h-9 px-3 rounded-full bg-slate-50 border border-slate-200/80 flex items-center gap-1.5 min-w-0 whitespace-nowrap cursor-pointer">
              <LucideIcons.Calendar size={13} className="text-slate-400 shrink-0" />
              <span className="text-xs font-medium text-slate-400 shrink-0">De</span>
              <input
                type="date"
                value={modalDataInicio}
                onChange={(e) => {
                  if (e.target.value) setModalDataInicio(e.target.value);
                }}
                className="w-full min-w-0 bg-transparent text-slate-700 text-xs font-medium tabular-nums outline-none cursor-pointer"
              />
            </label>
            <label className="h-9 px-3 rounded-full bg-slate-50 border border-slate-200/80 flex items-center gap-1.5 min-w-0 whitespace-nowrap cursor-pointer">
              <LucideIcons.Calendar size={13} className="text-slate-400 shrink-0" />
              <span className="text-xs font-medium text-slate-400 shrink-0">Até</span>
              <input
                type="date"
                value={modalDataFim}
                onChange={(e) => {
                  if (e.target.value) setModalDataFim(e.target.value);
                }}
                className="w-full min-w-0 bg-transparent text-slate-700 text-xs font-medium tabular-nums outline-none cursor-pointer"
              />
            </label>
          </div>
        }
        footer={
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between items-center text-slate-500">
              <span>Total recebido</span>
              <span className="font-semibold text-slate-800 tabular-nums">
                {formatarMoeda(totalModalPago)}
              </span>
            </div>
            <div className="flex justify-between items-center pt-1.5 border-t border-slate-100">
              <span className="font-semibold text-slate-800">A receber</span>
              <span className="text-base font-bold text-amber-600 tabular-nums">
                {formatarMoeda(totalModalAgendado)}
              </span>
            </div>
          </div>
        }
      >
        {recebimentosReal.length === 0 ? (
          <div className="py-10 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 bg-slate-50 border border-slate-200/70 rounded-2xl flex items-center justify-center mb-3 text-slate-400">
              <LucideIcons.Wallet size={20} strokeWidth={1.6} />
            </div>
            <p className="text-sm font-medium text-slate-700">Nenhum lançamento no período</p>
            <p className="text-xs text-slate-400 mt-0.5">
              Altere as datas acima para consultar outros períodos.
            </p>
          </div>
        ) : (
          <>
            {recebimentosAgendados.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-400 px-1">Agendados (a receber)</p>
                <div className="bg-slate-50/80 rounded-2xl border border-slate-200/70 divide-y divide-slate-200/60">
                  {recebimentosAgendados.map((recebimento) => (
                    <div
                      key={recebimento.id}
                      className="flex justify-between items-center gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-slate-800 truncate">
                          {recebimento.descricao || recebimento.categoria}
                        </p>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs text-slate-400">{recebimento.categoria}</span>
                          <span className="inline-flex items-center h-5 px-2 rounded-full bg-white border border-slate-200/80 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                            {formatarDataBR(recebimento.data)}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-amber-600 tabular-nums shrink-0">
                        {formatarMoeda(recebimento.valor)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {recebimentosPagos.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-400 px-1">Recebimentos concluídos</p>
                <div className="bg-slate-50/80 rounded-2xl border border-slate-200/70 divide-y divide-slate-200/60">
                  {recebimentosPagos.map((recebimento) => (
                    <div
                      key={recebimento.id}
                      className="flex justify-between items-center gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-slate-800 truncate">
                          {recebimento.descricao || recebimento.categoria}
                        </p>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs text-slate-400">{recebimento.categoria}</span>
                          <span className="inline-flex items-center h-5 px-2 rounded-full bg-white border border-slate-200/80 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                            {formatarDataBR(recebimento.data)}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-emerald-700 tabular-nums shrink-0">
                        {formatarMoeda(recebimento.valor)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </ModalBase>

      {/* MODAL 3: COMPROVANTE DE CONSUMO */}
      <ModalBase
        aberto={Boolean(vendaSelecionada)}
        onFechar={() => setVendaSelecionada(null)}
        titulo="Comprovante de Consumo"
        subtitulo={vendaInfoCupom ? vendaInfoCupom.local.rotulo : undefined}
        icone={<LucideIcons.ReceiptText size={18} strokeWidth={1.9} />}
        tomIcone="emerald"
        tamanho="sm"
        bodyClassName="bg-slate-50/60"
        headerActions={
          vendaSelecionada ? (
            <button
              type="button"
              onClick={() => void handleImprimirCupomVenda(vendaSelecionada)}
              className="h-8 px-3 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              title="Imprimir Cupom"
            >
              <LucideIcons.Printer size={13} strokeWidth={1.9} />
              <span className="hidden sm:inline">Imprimir</span>
            </button>
          ) : undefined
        }
        footer={
          vendaSelecionada ? (
            <button
              type="button"
              onClick={() => void handleImprimirCupomVenda(vendaSelecionada)}
              className="w-full h-11 rounded-full bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-all active:scale-95 cursor-pointer"
            >
              <LucideIcons.Printer size={15} strokeWidth={1.9} />
              <span>Imprimir Cupom para o Cliente</span>
            </button>
          ) : undefined
        }
      >
        {vendaSelecionada && vendaInfoCupom && (
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs font-sans text-xs text-slate-700 space-y-3.5">
            {/* Cabeçalho do Estabelecimento */}
            <div className="text-center space-y-1 pb-3 border-b border-dashed border-slate-200">
              <p className="text-sm font-bold tracking-tight text-slate-900 uppercase">
                {dadosEmpresa?.nome_exibicao ||
                  dadosEmpresa?.nome_fantasia ||
                  NOME_PADRAO_SISTEMA}
              </p>
              {(dadosEmpresa?.documento || dadosEmpresa?.telefone) && (
                <p className="text-xs text-slate-400">
                  {[
                    dadosEmpresa?.documento ? `Doc: ${dadosEmpresa.documento}` : '',
                    dadosEmpresa?.telefone ? `Tel: ${dadosEmpresa.telefone}` : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
              <div className="pt-1 flex justify-center">
                <span className="inline-flex items-center gap-1.5 px-2.5 h-6 rounded-full bg-slate-100 border border-slate-200/80 text-xs font-medium text-slate-600 whitespace-nowrap tabular-nums">
                  <LucideIcons.Clock size={11} className="text-slate-400 shrink-0" />
                  <span>
                    {formatarDataBR(vendaSelecionada.dataFechamento)} ·{' '}
                    {formatarHora(vendaSelecionada.dataFechamento)}
                  </span>
                </span>
              </div>
            </div>

            {vendaSelecionada.status === 'cancelada' && (
              <div className="bg-rose-50 p-3 rounded-2xl border border-rose-200 space-y-0.5">
                <p className="text-rose-700 font-semibold flex items-center gap-1.5 text-xs">
                  <LucideIcons.Ban size={13} /> Venda Cancelada / Estornada
                </p>
                <p className="text-rose-600 text-xs">
                  Por: {vendaSelecionada.canceladoPor} • Motivo:{' '}
                  {vendaSelecionada.motivoCancelamento}
                </p>
              </div>
            )}

            {/* Metadados do Atendimento */}
            <div className="space-y-1.5 pb-3 border-b border-dashed border-slate-200 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Local</span>
                <span className="font-semibold text-slate-900 text-right">
                  {vendaInfoCupom.local.rotulo}
                </span>
              </div>
              {vendaInfoCupom.comanda.numeroComanda && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Comanda</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    #{vendaInfoCupom.comanda.numeroComanda}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Cliente</span>
                <span className="font-semibold text-slate-800 uppercase truncate max-w-48 text-right">
                  {(vendaInfoCupom.comanda.nomeClienteLimpo || 'Consumidor').toUpperCase()}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Atendente</span>
                <span className="font-medium text-slate-700 uppercase truncate max-w-48 text-right">
                  {(vendaSelecionada.garcomNome || 'Equipe').toUpperCase()}
                </span>
              </div>
            </div>

            {/* Itens da Comanda */}
            <div className="space-y-2 pb-3 border-b border-dashed border-slate-200">
              <div className="flex justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider">
                <span>Itens</span>
                <span>Subtotal</span>
              </div>

              {vendaSelecionada.itens.map((item, idx) => (
                <div
                  key={item.id}
                  className={`flex justify-between items-center gap-3 text-xs ${
                    vendaSelecionada.status === 'cancelada' ? 'opacity-50 line-through' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">
                      {String(idx + 1).padStart(2, '0')}. {item.produto.nome.toUpperCase()}
                    </p>
                    <p className="text-xs text-slate-400 tabular-nums">
                      {item.quantidade} UN × {formatarMoeda(item.produto.preco)}
                    </p>
                  </div>
                  <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                    {formatarMoeda(item.produto.preco * item.quantidade)}
                  </span>
                </div>
              ))}
            </div>

            {/* Totais */}
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-500">
                <span>Quantidade de itens</span>
                <span className="tabular-nums">
                  {vendaSelecionada.itens.reduce((acc, i) => acc + i.quantidade, 0)} un.
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-100">
                <span className="font-semibold text-slate-900">Total da conta</span>
                <span className="text-base font-bold text-emerald-700 tabular-nums">
                  {formatarMoeda(vendaSelecionada.total)}
                </span>
              </div>
            </div>

            {/* Formas de Pagamento */}
            {vendaSelecionada.pagamentos && vendaSelecionada.pagamentos.length > 0 && (
              <div className="pt-2.5 border-t border-dashed border-slate-200 space-y-1.5 text-xs">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  Pagamentos registrados
                </p>
                {vendaSelecionada.pagamentos.map((pag, i) => (
                  <div key={i} className="flex justify-between items-center text-slate-700">
                    <span className="font-medium">{pag.metodo}</span>
                    <span className="font-semibold tabular-nums">{formatarMoeda(pag.valor)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </ModalBase>
    </div>
  );
}
