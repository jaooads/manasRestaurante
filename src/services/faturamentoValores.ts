import type { Pedido } from "../models/pedido.js";

export const fusoFaturamento = "America/Sao_Paulo";
export const centavos = (valor: unknown) => Math.round(Number(valor || 0) * 100);

export function pagamentosDoPedido(pedido: Pedido) {
    if (pedido.pagamentos?.length) {
        return pedido.pagamentos.map(pagamento => ({
            id: pagamento.id,
            valor: centavos(pagamento.valor),
            forma: pagamento.formaPagamento,
            data: pagamento.data,
            descricao: pagamento.descricao
        }));
    }

    if (pedido.status === "pago" && pedido.formaPagamento) {
        return [{
            id: null,
            valor: centavos(pedido.total),
            forma: pedido.formaPagamento,
            data: pedido.data,
            descricao: "Pagamento integral"
        }];
    }

    return [];
}
