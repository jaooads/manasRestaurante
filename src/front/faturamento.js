const API = "http://localhost:3000/api";
const moeda = valor => Number(valor || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataFormatada = valor => new Date(`${valor}T12:00:00`).toLocaleDateString("pt-BR");
const dataHoraFormatada = valor => new Date(valor).toLocaleString("pt-BR");
const nomesForma = { dinheiro: "Dinheiro", pix: "PIX", cartao: "Cartão", nota: "Nota" };
const nomesStatus = { pago: "Pago", concluido: "Concluído", em_preparo: "Em preparo" };

let resultadoAtual = null;
let pedidosExibidos = [];

function escaparHtml(valor) {
    return String(valor ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function dataInput(data) {
    const ano = data.getFullYear();
    const mes = String(data.getMonth() + 1).padStart(2, "0");
    const dia = String(data.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
}

function definirPeriodo(tipo) {
    const fim = new Date();
    const inicio = new Date(fim);
    if (tipo === "todos") {
        document.getElementById("dataInicio").value = "";
        document.getElementById("dataFim").value = "";
        document.querySelectorAll("[data-periodo]").forEach(botao => botao.classList.toggle("ativo", botao.dataset.periodo === tipo));
        return;
    }
    if (tipo === "7dias") inicio.setDate(fim.getDate() - 6);
    if (tipo === "30dias") inicio.setDate(fim.getDate() - 29);
    if (tipo === "mes") inicio.setDate(1);
    document.getElementById("dataInicio").value = dataInput(inicio);
    document.getElementById("dataFim").value = dataInput(fim);
    document.querySelectorAll("[data-periodo]").forEach(botao => botao.classList.toggle("ativo", botao.dataset.periodo === tipo));
}

async function carregarProdutos() {
    try {
        const resposta = await fetch(`${API}/produtos`);
        const produtos = await resposta.json();
        document.getElementById("produtoFiltro").innerHTML = `<option value="">Todos os produtos</option>${
            (Array.isArray(produtos) ? produtos : []).map(produto =>
                `<option value="${produto.id}">${escaparHtml(produto.nome)}</option>`
            ).join("")
        }`;
    } catch (error) {
        console.error("Erro ao carregar produtos:", error);
    }
}

function parametrosFiltros() {
    const parametros = new URLSearchParams();
    const campos = {
        dataInicio: document.getElementById("dataInicio").value,
        dataFim: document.getElementById("dataFim").value,
        cliente: document.getElementById("clienteFiltro").value.trim(),
        produto: document.getElementById("produtoFiltro").value,
        formaPagamento: document.getElementById("formaPagamentoFiltro").value,
        status: document.getElementById("statusFiltro").value
    };
    Object.entries(campos).forEach(([chave, valor]) => { if (valor) parametros.set(chave, valor); });
    return parametros;
}

async function carregarFaturamento() {
    const mensagem = document.getElementById("mensagemFaturamento");
    const conteudo = document.getElementById("conteudoFaturamento");
    mensagem.hidden = false;
    mensagem.className = "mensagem";
    mensagem.textContent = "Carregando faturamento...";
    conteudo.hidden = true;

    try {
        const resposta = await fetch(`${API}/faturamento?${parametrosFiltros()}`);
        const dados = await resposta.json();
        if (!resposta.ok) throw new Error(dados.msg || "Erro ao carregar faturamento");
        resultadoAtual = dados;
        renderizarFaturamento(dados);
        mensagem.hidden = true;
        conteudo.hidden = false;
    } catch (error) {
        mensagem.className = "mensagem erro";
        mensagem.textContent = error.message;
    }
}

function renderizarFaturamento(dados) {
    const resumo = dados.resumo;
    document.getElementById("valorPedidos").textContent = moeda(resumo.valorPedidos);
    document.getElementById("valorRecebido").textContent = moeda(resumo.recebido);
    document.getElementById("valorEmAberto").textContent = moeda(resumo.emAberto);
    document.getElementById("quantidadePedidos").textContent = resumo.pedidos;
    document.getElementById("quantidadeItens").textContent = `${resumo.itens} ${resumo.itens === 1 ? "item" : "itens"} vendidos`;
    document.getElementById("ticketMedio").textContent = moeda(resumo.ticketMedio);
    document.getElementById("percentualRecebido").textContent = `${resumo.percentualRecebido}% do valor dos pedidos`;
    renderizarFormas(dados.porFormaPagamento);
    renderizarStatus(dados.porStatus);
    renderizarDias(dados.porDia);
    renderizarProdutos(dados.produtos);
    renderizarClientes(dados.clientes);
    pedidosExibidos = dados.pedidos;
    renderizarPedidos(pedidosExibidos);
}

function renderizarFormas(formas) {
    const container = document.getElementById("formasPagamentoGrafico");
    if (!formas.length) {
        container.innerHTML = `<div class="vazio">Nenhum recebimento no período.</div>`;
        return;
    }
    container.innerHTML = formas.map(item => `
        <div class="barra-item">
            <div class="barra-item-topo"><span>${nomesForma[item.formaPagamento] || escaparHtml(item.formaPagamento)}</span><strong>${moeda(item.valor)}</strong></div>
            <div class="barra-trilho"><div class="barra-preenchimento" style="width:${Math.max(2, item.percentual)}%"></div></div>
            <small>${item.percentual}% · ${item.transacoes} ${item.transacoes === 1 ? "pagamento" : "pagamentos"}</small>
        </div>`).join("");
}

function renderizarStatus(status) {
    const todos = ["pago", "concluido", "em_preparo"];
    const mapa = Object.fromEntries(status.map(item => [item.status, item]));
    document.getElementById("statusPedidos").innerHTML = todos.map(chave => {
        const item = mapa[chave] || { pedidos: 0, valor: 0 };
        return `<div class="status-card"><span>${nomesStatus[chave]}</span><strong>${item.pedidos}</strong><small>${moeda(item.valor)}</small></div>`;
    }).join("");
}

function renderizarDias(dias) {
    const maximo = Math.max(1, ...dias.map(dia => Math.max(dia.recebido, dia.valorPedidos)));
    document.getElementById("graficoDiario").innerHTML = dias.length ? dias.map(dia => {
        const altura = Math.max(2, Math.round((dia.recebido / maximo) * 145));
        return `<div class="coluna-dia" title="${dataFormatada(dia.data)}: ${moeda(dia.recebido)} recebido">
            <div class="coluna-dia-barra" style="height:${altura}px"></div><small>${dia.data.slice(8, 10)}/${dia.data.slice(5, 7)}</small>
        </div>`;
    }).join("") : `<div class="vazio">Sem movimentação diária.</div>`;

    document.getElementById("tabelaDias").innerHTML = dias.length ? [...dias].reverse().map(dia => `
        <tr><td>${dataFormatada(dia.data)}</td><td>${dia.pedidos}</td><td>${moeda(dia.valorPedidos)}</td><td class="valor-positivo">${moeda(dia.recebido)}</td><td class="valor-aberto">${moeda(dia.emAberto)}</td></tr>
    `).join("") : `<tr><td colspan="5" class="vazio">Nenhum dia encontrado.</td></tr>`;
}

function renderizarProdutos(produtos) {
    document.getElementById("tabelaProdutos").innerHTML = produtos.length ? produtos.map(item => `
        <tr><td>${escaparHtml(item.descricao)}</td><td>${item.quantidade}</td><td>${item.pedidos}</td><td>${moeda(item.valor)}</td></tr>
    `).join("") : `<tr><td colspan="4" class="vazio">Nenhum produto encontrado.</td></tr>`;
}

function renderizarClientes(clientes) {
    document.getElementById("tabelaClientes").innerHTML = clientes.length ? clientes.map(item => `
        <tr><td>${escaparHtml(item.cliente)}</td><td>${item.pedidos}</td><td>${moeda(item.valorPedidos)}</td><td class="valor-positivo">${moeda(item.recebido)}</td></tr>
    `).join("") : `<tr><td colspan="4" class="vazio">Nenhum cliente encontrado.</td></tr>`;
}

function renderizarPedidos(pedidos) {
    document.getElementById("totalDetalhes").textContent = `${pedidos.length} ${pedidos.length === 1 ? "pedido encontrado" : "pedidos encontrados"}.`;
    document.getElementById("tabelaPedidos").innerHTML = pedidos.length ? pedidos.map(pedido => `
        <tr>
            <td>#${pedido.id}</td>
            <td>${dataHoraFormatada(pedido.data)}</td>
            <td>${escaparHtml(pedido.cliente)}</td>
            <td><span class="status-badge status-${pedido.status}">${nomesStatus[pedido.status] || pedido.status}</span></td>
            <td>${moeda(pedido.total)}</td>
            <td class="valor-positivo">${moeda(pedido.recebido)}</td>
            <td class="${pedido.saldo > 0 ? "valor-aberto" : ""}">${moeda(pedido.saldo)}</td>
            <td>${pedido.formasPagamento.map(forma => nomesForma[forma] || forma).join(" + ") || "—"}</td>
            <td><details><summary>Visualizar</summary><div class="detalhes-pedido">
                <strong>Itens</strong><ul>${pedido.itens.map(item => `<li>${escaparHtml(item.descricao)} x${item.quantidade} — ${moeda(item.total)}</li>`).join("") || "<li>Nenhum item</li>"}</ul>
                <strong>Pagamentos</strong><ul>${pedido.pagamentos.map(pg => `<li>${nomesForma[pg.formaPagamento] || pg.formaPagamento}: ${moeda(pg.valor)}${pg.descricao ? ` — ${escaparHtml(pg.descricao)}` : ""}</li>`).join("") || "<li>Nenhum pagamento</li>"}</ul>
            </div></details></td>
        </tr>`).join("") : `<tr><td colspan="9" class="vazio">Nenhum pedido encontrado.</td></tr>`;
}

function filtrarTabelaLocal() {
    const termo = document.getElementById("buscaTabela").value.trim().toLocaleLowerCase("pt-BR");
    pedidosExibidos = !termo ? resultadoAtual.pedidos : resultadoAtual.pedidos.filter(pedido => {
        const texto = [pedido.id, pedido.cliente, pedido.status, ...pedido.itens.map(item => item.descricao), ...pedido.formasPagamento].join(" ").toLocaleLowerCase("pt-BR");
        return texto.includes(termo);
    });
    renderizarPedidos(pedidosExibidos);
}

function campoCsv(valor) {
    const texto = String(valor ?? "").replaceAll('"', '""');
    return `"${texto}"`;
}

function exportarCsv() {
    if (!resultadoAtual) return;
    const linhas = [["Pedido", "Data", "Cliente", "Status", "Itens", "Total", "Recebido", "Saldo", "Formas de pagamento"]];
    pedidosExibidos.forEach(pedido => linhas.push([
        pedido.id,
        dataHoraFormatada(pedido.data),
        pedido.cliente,
        nomesStatus[pedido.status] || pedido.status,
        pedido.itens.map(item => `${item.descricao} x${item.quantidade}`).join(" | "),
        pedido.total.toFixed(2).replace(".", ","),
        pedido.recebido.toFixed(2).replace(".", ","),
        pedido.saldo.toFixed(2).replace(".", ","),
        pedido.formasPagamento.map(forma => nomesForma[forma] || forma).join(" + ")
    ]));
    const csv = "\uFEFF" + linhas.map(linha => linha.map(campoCsv).join(";")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `faturamento_${document.getElementById("dataInicio").value || "inicio"}_${document.getElementById("dataFim").value || "hoje"}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
}

document.getElementById("filtrosForm").addEventListener("submit", event => { event.preventDefault(); carregarFaturamento(); });
document.querySelectorAll("[data-periodo]").forEach(botao => botao.addEventListener("click", () => { definirPeriodo(botao.dataset.periodo); carregarFaturamento(); }));
document.getElementById("limparFiltrosBtn").addEventListener("click", () => {
    document.getElementById("filtrosForm").reset();
    definirPeriodo("mes");
    carregarFaturamento();
});
document.getElementById("buscaTabela").addEventListener("input", filtrarTabelaLocal);
document.getElementById("exportarBtn").addEventListener("click", exportarCsv);
document.getElementById("imprimirBtn").addEventListener("click", () => window.print());
document.getElementById("voltarCaixaBtn").addEventListener("click", () => { window.location.href = "caixa.html"; });

window.addEventListener("DOMContentLoaded", async () => {
    definirPeriodo("mes");
    await carregarProdutos();
    await carregarFaturamento();
});
