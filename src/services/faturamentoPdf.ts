import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import type { FaturamentoCliente } from "./faturamentoCliente.js";
import { fusoFaturamento } from "./faturamentoValores.js";

const logo = fileURLToPath(new URL("../../assets/logo_manas_transparente.png", import.meta.url));
const verde = "#194D35";
const claro = "#EFF3EF";
const texto = "#26332D";
const margem = 42;
const limite = 779;
const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const reais = (valor: number) => moeda.format(valor / 100);
const dataBR = (data: string) => data.split("-").reverse().join("/");
const limpar = (valor: string) => valor.replace(/\s+/gu, " ").trim();

export function nomeArquivoFaturamento(dados: FaturamentoCliente) {
    const cliente = dados.cliente.nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
        .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "cliente";
    return `faturamento-${cliente}-${dados.dataInicio}-a-${dados.dataFim}.pdf`;
}

export async function gerarFaturamentoPdf(dados: FaturamentoCliente, { emissao = new Date(), demonstracao = false } = {}): Promise<Buffer> {
    const diaEmissao = new Intl.DateTimeFormat("sv-SE", { timeZone: fusoFaturamento, dateStyle: "short" }).format(emissao);
    const doc = new PDFDocument({
        size: "A4",
        margins: { top: margem, left: margem, right: margem, bottom: margem },
        bufferPages: true,
        info: { Title: "Faturamento por cliente", Author: "Manas Restaurante", CreationDate: new Date(`${diaEmissao}T03:00:00Z`) }
    });
    const partes: Buffer[] = [];
    const resultado = new Promise<Buffer>((resolve, reject) => {
        doc.on("data", (parte: Buffer) => partes.push(parte));
        doc.on("end", () => resolve(Buffer.concat(partes)));
        doc.on("error", reject);
    });

    const colunas = [
        { nome: "Data", x: 52, largura: 65, alinhar: "left" },
        { nome: "Descrição", x: 117, largura: 190, alinhar: "left" },
        { nome: "Quantidade", x: 307, largura: 57, alinhar: "right" },
        { nome: "Valor unitário", x: 374, largura: 75, alinhar: "right" },
        { nome: "Total", x: 459, largura: 84, alinhar: "right" }
    ] as const;
    const largura = doc.page.width - 2 * margem;
    let y = margem;

    function textoColuna(valor: string, coluna: typeof colunas[number], tamanho: number, posicaoY: number) {
        doc.fontSize(tamanho);
        const medida = doc.widthOfString(valor);
        if (medida > coluna.largura) doc.fontSize(tamanho * coluna.largura / medida);
        const x = coluna.alinhar === "right" ? coluna.x + coluna.largura - doc.widthOfString(valor) : coluna.x;
        doc.text(valor, x, posicaoY, { lineBreak: false });
    }

    function cabecalhoTabela() {
        doc.rect(margem, y, largura, 25).fill(verde);
        doc.font("Helvetica-Bold").fillColor("white");
        colunas.forEach(coluna => textoColuna(coluna.nome, coluna, 9, y + 8));
        y += 25;
    }

    function proximaPagina() {
        doc.addPage();
        y = margem;
        cabecalhoTabela();
    }

    function quebrarDescricao(descricao: string) {
        const linhas: string[] = [];
        const larguraDescricao = colunas[1].largura - 8;
        let linha = "";
        for (const palavra of descricao.split(" ")) {
            const candidata = linha ? `${linha} ${palavra}` : palavra;
            if (doc.widthOfString(candidata) <= larguraDescricao) {
                linha = candidata;
                continue;
            }
            if (linha) linhas.push(linha);
            linha = "";
            for (const letra of palavra) {
                if (doc.widthOfString(linha + letra) > larguraDescricao) {
                    linhas.push(linha);
                    linha = "";
                }
                linha += letra;
            }
        }
        if (linha) linhas.push(linha);
        return linhas;
    }

    doc.image(logo, 447, 38, { fit: [106, 76], align: "right", valign: "center" });
    doc.font("Helvetica-Bold").fontSize(25).fillColor(verde).text("Faturamento por cliente", margem, 52);
    doc.font("Helvetica").fontSize(10).fillColor(texto).text(`Emissão: ${dataBR(diaEmissao)}`, margem, 85);
    if (demonstracao) doc.font("Helvetica-Bold").fillColor(verde).text("DEMONSTRAÇÃO · Dados fictícios", margem, 103);
    doc.moveTo(margem, 123).lineTo(doc.page.width - margem, 123).strokeColor(verde).stroke();

    doc.font("Helvetica").fontSize(11).fillColor(texto)
        .text("Empresa: Manas Restaurante", margem, 139, { lineGap: 4 })
        .text(`Cliente: ${limpar(dados.cliente.nome)}`, { width: largura, lineGap: 4 })
        .text(`Período: ${dataBR(dados.dataInicio)} a ${dataBR(dados.dataFim)}`, { lineGap: 4 });
    y = doc.y + 19;
    cabecalhoTabela();

    if (!dados.linhas.length) {
        doc.font("Helvetica").fontSize(10).fillColor(texto).text("Nenhum consumo no período.", margem + 10, y + 10);
        y += 30;
    }

    dados.linhas.forEach((linha, indice) => {
        doc.font("Helvetica").fontSize(10);
        const descricao = quebrarDescricao(limpar(linha.descricao) || "Consumo");
        const alturaLinha = 12;
        const espacoResumo = indice === dados.linhas.length - 1 ? 94 : 0;
        let inicio = 0;

        while (inicio < descricao.length) {
            const restantes = descricao.length - inicio;
            const disponivel = limite - y;
            const alturaCompleta = Math.max(25, restantes * alturaLinha + 14);
            const cabeNaPagina = alturaCompleta + espacoResumo <= limite - margem - 25;
            if (disponivel < 26 || (cabeNaPagina && alturaCompleta + espacoResumo > disponivel)) proximaPagina();

            const capacidade = Math.floor((limite - y - 14) / alturaLinha);
            let quantidade = Math.min(restantes, capacidade);
            if (quantidade === restantes && alturaCompleta + espacoResumo > limite - y) quantidade--;
            const altura = Math.max(25, quantidade * alturaLinha + 14);
            if (indice % 2 === 1) doc.rect(margem, y, largura, altura).fill(claro);
            doc.font("Helvetica").fontSize(10).fillColor(texto);
            if (inicio === 0) {
                textoColuna(dataBR(linha.data), colunas[0], 10, y + 7);
                textoColuna(String(linha.quantidade ?? "—"), colunas[2], 10, y + 7);
                textoColuna(linha.unitario === null ? "—" : reais(linha.unitario), colunas[3], 10, y + 7);
                textoColuna(reais(linha.total), colunas[4], 10, y + 7);
            }
            descricao.slice(inicio, inicio + quantidade).forEach((parte, indiceParte) => {
                textoColuna(parte, colunas[1], 10, y + 7 + indiceParte * alturaLinha);
            });
            inicio += quantidade;
            y += altura;
        }
    });

    y += 14;
    doc.roundedRect(margem, y, largura, 80, 4).fill(claro);
    const resumo = dados.resumo;
    const contagemPedidos = `${resumo.pedidos} ${resumo.pedidos === 1 ? "pedido" : "pedidos"}`;
    const itens = resumo.itens === 1 ? "item consumido" : "itens consumidos";
    const contagemItens = `${resumo.itens} ${demonstracao ? "refeições" : itens}`;
    doc.font("Helvetica-Bold").fontSize(13).fillColor(verde).text("Total faturado", margem + 12, y + 12);
    doc.fontSize(16).text(reais(resumo.total), margem + 12, y + 10, { width: largura - 24, align: "right" });
    doc.font("Helvetica").fontSize(10).fillColor(texto)
        .text(`Recebido: ${reais(resumo.recebido)}   •   Saldo em aberto: ${reais(resumo.emAberto)}`, margem + 12, y + 38)
        .text(`${contagemPedidos}   •   ${contagemItens}`, margem + 12, y + 56);

    const paginas = doc.bufferedPageRange();
    for (let pagina = 0; pagina < paginas.count; pagina++) {
        doc.switchToPage(pagina);
        const rodape = doc.page.height - 48;
        doc.moveTo(margem, rodape).lineTo(doc.page.width - margem, rodape).strokeColor(claro).stroke();
        doc.font("Helvetica").fontSize(9).fillColor(texto)
            .text("Demonstrativo de faturamento • Não comprova pagamento", margem, rodape + 10, { lineBreak: false });
        const numero = `${pagina + 1} / ${paginas.count}`;
        doc.text(numero, doc.page.width - margem - doc.widthOfString(numero), rodape + 10, { lineBreak: false });
    }
    doc.end();
    return resultado;
}
