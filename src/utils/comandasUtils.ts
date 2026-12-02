// src/utils/comandasUtils.ts
import type { ItemComanda, Mesa, SubComandaMesa } from '../types';

export const OFFSET_COMANDA_AVULSA = 10000;
export const COMANDA_ID_PADRAO = 'cmd_padrao';

export function limparNumeroCartao(valor: string): string {
  const apenasDigitos = (valor || '').replace(/\D/g, '');
  if (!apenasDigitos) return '';
  const num = parseInt(apenasDigitos, 10);
  if (!Number.isFinite(num) || num <= 0 || num > 99999) return '';
  return String(num);
}

export function ehComandaAvulsa(numeroMesa: number): boolean {
  return numeroMesa >= OFFSET_COMANDA_AVULSA;
}

export function obterNumeroCartaoAvulsa(numeroMesa: number): string {
  return String(Math.max(1, numeroMesa - OFFSET_COMANDA_AVULSA));
}

export function formatarIdentificacaoLocal(numeroMesa: number): {
  sigla: string;
  rotulo: string;
  isAvulsa: boolean;
} {
  if (ehComandaAvulsa(numeroMesa)) {
    const cartao = obterNumeroCartaoAvulsa(numeroMesa);
    return {
      sigla: `#${cartao}`,
      rotulo: `Comanda #${cartao} (Avulsa)`,
      isAvulsa: true
    };
  }
  const numStr = String(numeroMesa).padStart(2, '0');
  return {
    sigla: numStr,
    rotulo: `Mesa ${numStr}`,
    isAvulsa: false
  };
}

export function criarIdComandaPorCartao(numeroCartao: string): string {
  const cartaoLimpo = limparNumeroCartao(numeroCartao);
  return cartaoLimpo ? `cmd_${cartaoLimpo}` : COMANDA_ID_PADRAO;
}

export function criarIdComandaPorNomeCliente(nome: string): string {
  const slug = (nome || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug ? `cmd_cli_${slug}` : COMANDA_ID_PADRAO;
}

export function extrairInfoComandaCliente(nomeClienteRaw?: string): {
  numeroComanda?: string;
  nomeClienteLimpo: string;
} {
  const texto = (nomeClienteRaw || '').trim();
  if (!texto) {
    return { nomeClienteLimpo: '' };
  }
  if (!texto.includes('|')) {
    const match = texto.match(/^#(\d+)\s*(.*)$/);
    if (match) {
      const numeroComanda = limparNumeroCartao(match[1]);
      return {
        numeroComanda: numeroComanda || undefined,
        nomeClienteLimpo: match[2].trim()
      };
    }
  }
  return { nomeClienteLimpo: texto };
}

export function serializarSubcomandasParaNomeCliente(subcomandas: SubComandaMesa[]): string {
  return subcomandas
    .map((sub) => {
      const num = limparNumeroCartao(sub.numeroComanda);
      const nomeLimpo = sub.nomeCliente.replace(/\|/g, ' ').trim().toUpperCase();
      if (num && nomeLimpo) return `#${num} ${nomeLimpo}`;
      if (num) return `#${num}`;
      return nomeLimpo;
    })
    .filter(Boolean)
    .join(' | ');
}

/**
 * Reconstrói a lista de sub-comandas ativas de uma mesa combinando os metadados
 * gravados nos itens e os segmentos "#<cartao> <CLIENTE>" de mesa.nomeCliente.
 */
export function extrairSubcomandasDaMesa(mesa?: Mesa | null): SubComandaMesa[] {
  if (!mesa) return [];

  const mapa = new Map<string, SubComandaMesa>();
  const mapaPorNomeSemCartao = new Map<string, string>();

  // Mapeia previamente os comandaId gravados nos itens para preservar comandas individuais sem cartão
  (mesa.itens || []).forEach((item: ItemComanda) => {
    const numeroComanda = item.numeroComanda ? limparNumeroCartao(item.numeroComanda) : '';
    const id =
      item.comandaId ||
      (numeroComanda ? criarIdComandaPorCartao(numeroComanda) : COMANDA_ID_PADRAO);
    const nomeItem = (item.nomeClienteComanda || '').trim().toUpperCase();
    if (!numeroComanda && nomeItem && !mapaPorNomeSemCartao.has(nomeItem)) {
      mapaPorNomeSemCartao.set(nomeItem, id);
    }
  });

  // 1. Parseia os segmentos salvos em mesa.nomeCliente (ex: "JOÃO | #105 MARIA | PEDRO")
  const segmentos = (mesa.nomeCliente || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  segmentos.forEach((seg) => {
    const match = seg.match(/^#(\d+)\s*(.*)$/);
    if (match) {
      const numeroComanda = limparNumeroCartao(match[1]);
      const nomeCliente = match[2].trim();
      const id = criarIdComandaPorCartao(numeroComanda);
      if (!mapa.has(id)) {
        mapa.set(id, {
          id,
          numeroComanda,
          nomeCliente,
          criadoEm: new Date().toISOString()
        });
      }
    } else {
      const numeroComanda = ehComandaAvulsa(mesa.numero)
        ? obterNumeroCartaoAvulsa(mesa.numero)
        : '';
      const nomeNormalizado = seg.toUpperCase();
      const idPorItens = !numeroComanda ? mapaPorNomeSemCartao.get(nomeNormalizado) : undefined;
      const id = numeroComanda
        ? criarIdComandaPorCartao(numeroComanda)
        : idPorItens ||
          (!mapa.has(COMANDA_ID_PADRAO)
            ? COMANDA_ID_PADRAO
            : criarIdComandaPorNomeCliente(seg));
      if (!mapa.has(id)) {
        mapa.set(id, {
          id,
          numeroComanda,
          nomeCliente: seg,
          criadoEm: new Date().toISOString()
        });
      }
    }
  });

  // 2. Garante inclusão de sub-comandas presentes diretamente nos itens da mesa
  (mesa.itens || []).forEach((item: ItemComanda) => {
    const numeroComanda = item.numeroComanda ? limparNumeroCartao(item.numeroComanda) : '';
    const id =
      item.comandaId ||
      (numeroComanda ? criarIdComandaPorCartao(numeroComanda) : COMANDA_ID_PADRAO);
    const nomeItem = (item.nomeClienteComanda || '').trim();

    const existente = mapa.get(id);
    if (!existente) {
      mapa.set(id, {
        id,
        numeroComanda,
        nomeCliente: nomeItem || (!numeroComanda ? mesa.nomeCliente || '' : ''),
        criadoEm: item.horaPedido || new Date().toISOString()
      });
    } else if (!existente.nomeCliente && nomeItem) {
      mapa.set(id, { ...existente, nomeCliente: nomeItem });
    }
  });

  return Array.from(mapa.values());
}

/**
 * Verifica se o número de cartão físico já está em uso em alguma mesa ocupada ou comanda avulsa ativa.
 */
export function validarCartaoComandaDisponivel(
  mesas: Mesa[],
  numeroCartao: string,
  ignorarComandaId?: string
): { disponivel: boolean; localConflito?: string } {
  const cartaoLimpo = limparNumeroCartao(numeroCartao);
  if (!cartaoLimpo) {
    return { disponivel: false, localConflito: 'Número de cartão inválido' };
  }

  for (const mesa of mesas) {
    if (mesa.status !== 'ocupada') continue;

    if (ehComandaAvulsa(mesa.numero)) {
      const cartaoAvulsa = obterNumeroCartaoAvulsa(mesa.numero);
      const idAvulsa = criarIdComandaPorCartao(cartaoAvulsa);
      if (cartaoAvulsa === cartaoLimpo && idAvulsa !== ignorarComandaId) {
        return {
          disponivel: false,
          localConflito: `Comanda Avulsa #${cartaoAvulsa}`
        };
      }
    }

    const subs = extrairSubcomandasDaMesa(mesa);
    for (const sub of subs) {
      if (
        sub.numeroComanda &&
        limparNumeroCartao(sub.numeroComanda) === cartaoLimpo &&
        sub.id !== ignorarComandaId
      ) {
        const infoLocal = formatarIdentificacaoLocal(mesa.numero);
        return {
          disponivel: false,
          localConflito: `${infoLocal.rotulo}${sub.nomeCliente ? ` (${sub.nomeCliente})` : ''}`
        };
      }
    }
  }

  return { disponivel: true };
}
