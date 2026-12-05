import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { gerarFaturamentoPdf } from "../dist/services/faturamentoPdf.js";

const linhas = [8, 10, 9, 12, 6].map((quantidade, indice) => ({
    data: `2026-12-0${indice + 1}`,
    descricao: "Almoço",
    quantidade,
    unitario: 2500,
    total: quantidade * 2500
}));
const pedidos = linhas.map((linha, indice) => ({
    id: indice + 1,
    data: linha.data,
    status: "concluido",
    total: linha.total,
    recebido: 0,
    emAberto: linha.total
}));
const total = linhas.reduce((soma, linha) => soma + linha.total, 0);
const dados = {
    cliente: { id: 1, nome: "Brustruque" },
    dataInicio: linhas[0].data,
    dataFim: linhas.at(-1).data,
    resumo: {
        pedidos: pedidos.length,
        itens: linhas.reduce((soma, linha) => soma + linha.quantidade, 0),
        total,
        recebido: 0,
        emAberto: total
    },
    pedidos,
    linhas
};
const arquivo = resolve(process.argv[2] ?? "faturamento_manas_demonstracao.pdf");
await writeFile(arquivo, await gerarFaturamentoPdf(dados, {
    demonstracao: true,
    emissao: new Date("2026-12-05T15:00:00Z")
}));
console.log(arquivo);
