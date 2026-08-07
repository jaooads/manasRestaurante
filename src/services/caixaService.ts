import { Transaction } from "sequelize";
import { Caixa } from "../models/caixa.js";
import { Cliente } from "../models/cliente.js";
import { ItemPedido } from "../models/itemPedido.js";
import { PagamentoPedido } from "../models/pagamentoPedido.js";
import { Pedido } from "../models/pedido.js";

type FormaPagamento = "dinheiro" | "pix" | "cartao" | "nota";

export type MovimentoCaixa = {
    pagamentoId: number | null;
    pedidoId: number;
    cliente: string;
    itens: Array<{ descricao: string; quantidade: number }>;
    valorRecebido: number;
    formaPagamento: FormaPagamento | null;
    data: Date;
    legado: boolean;
};

export type ResumoCaixa = {
    totalVendido: number;
    totaisPorPagamento: Record<FormaPagamento, number>;
    movimentacoes: MovimentoCaixa[];
};

const emCentavos = (valor: unknown) => Math.round(Number(valor || 0) * 100);

function dadosPedido(pedido: Pedido) {
    return {
        cliente: pedido.Cliente?.nome || "-",
        itens: (pedido.itens || []).map(item => ({
            descricao: item.descricao,
            quantidade: item.quantidade
        }))
    };
}

export async function obterResumoCaixa(
    caixa: Caixa,
    transaction?: Transaction
): Promise<ResumoCaixa> {
    const pedidosComPagamentos = await Pedido.findAll({
        include: [
            { model: Cliente, attributes: ["nome"] },
            { model: ItemPedido, as: "itens", attributes: ["descricao", "quantidade"] },
            {
                model: PagamentoPedido,
                as: "pagamentos",
                where: { caixaId: caixa.id },
                required: true
            }
        ],
        transaction
    });

    const movimentacoes: MovimentoCaixa[] = pedidosComPagamentos.flatMap(pedido => {
        const dados = dadosPedido(pedido);
        return (pedido.pagamentos || []).map(pagamento => ({
            pagamentoId: pagamento.id,
            pedidoId: pedido.id,
            ...dados,
            valorRecebido: emCentavos(pagamento.valor) / 100,
            formaPagamento: pagamento.formaPagamento,
            data: pagamento.data,
            legado: false
        }));
    });

    // Compatibilidade com vendas antigas, anteriores ao registro detalhado de pagamentos.
    const pedidosLegados = await Pedido.findAll({
        where: { caixaId: caixa.id, status: "pago" },
        include: [
            { model: Cliente, attributes: ["nome"] },
            { model: ItemPedido, as: "itens", attributes: ["descricao", "quantidade"] },
            { model: PagamentoPedido, as: "pagamentos", required: false }
        ],
        transaction
    });

    pedidosLegados
        .filter(pedido => !pedido.pagamentos?.length)
        .forEach(pedido => {
            movimentacoes.push({
                pagamentoId: null,
                pedidoId: pedido.id,
                ...dadosPedido(pedido),
                valorRecebido: emCentavos(pedido.total) / 100,
                formaPagamento: pedido.formaPagamento as FormaPagamento | null,
                data: pedido.data,
                legado: true
            });
        });

    movimentacoes.sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime());

    const totaisEmCentavos: Record<FormaPagamento, number> = {
        dinheiro: 0,
        pix: 0,
        cartao: 0,
        nota: 0
    };

    for (const movimentacao of movimentacoes) {
        if (movimentacao.formaPagamento) {
            totaisEmCentavos[movimentacao.formaPagamento] += emCentavos(movimentacao.valorRecebido);
        }
    }

    const totalEmCentavos = movimentacoes.reduce(
        (soma, movimentacao) => soma + emCentavos(movimentacao.valorRecebido),
        0
    );
    return {
        totalVendido: totalEmCentavos / 100,
        totaisPorPagamento: {
            dinheiro: totaisEmCentavos.dinheiro / 100,
            pix: totaisEmCentavos.pix / 100,
            cartao: totaisEmCentavos.cartao / 100,
            nota: totaisEmCentavos.nota / 100
        },
        movimentacoes
    };
}
