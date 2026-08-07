const statusCaixa = document.getElementById("statusCaixa");
const totalVendido = document.getElementById("totalVendido");
const totaisPagamento = document.getElementById("totaisPagamento");
const tbodyHistorico = document.querySelector("#historicoCaixa tbody");
const ipcSistema = typeof require === "function" ? require("electron").ipcRenderer : null;

let caixaAberto = null;
let caixas = [];
let movimentacoesCaixa = [];
let ultimoStatusAtualizacao = null;

const formatarMoeda = valor => Number(valor || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
});


function mostrarNotificacao(msg, tipo = "success") {
    const notif = document.createElement("div");
    notif.textContent = msg;
    notif.style.position = "fixed";
    notif.style.top = "20px";
    notif.style.right = "20px";
    notif.style.padding = "10px 20px";
    notif.style.backgroundColor = tipo === "error" ? "#ef4444" : "#4CAF50";
    notif.style.color = "#fff";
    notif.style.borderRadius = "8px";
    notif.style.zIndex = "9999";
    notif.style.boxShadow = "0 4px 10px rgba(0,0,0,0.3)";
    document.body.appendChild(notif);
    setTimeout(() => notif.remove(), 2500);
}

// Carregar status do caixa
async function carregarCaixa() {
    try {
        const res = await fetch("http://localhost:3000/api/caixa/atual");
        const data = await res.json();
        if (!res.ok) throw new Error(data.msg || "Erro ao consultar o caixa");

        caixaAberto = data.caixa;
        movimentacoesCaixa = data.movimentacoes || [];
        atualizarTotais(data.totalVendido, data.totaisPorPagamento);

        if (caixaAberto) {
            statusCaixa.textContent = `Aberto em ${new Date(caixaAberto.dataAbertura).toLocaleString()}`;
            statusCaixa.style.color = "#10b981";
            carregarMovimentacoes();
        } else {
            statusCaixa.textContent = "Fechado";
            statusCaixa.style.color = "#ef4444";
            tbodyHistorico.innerHTML = `<tr><td colspan="6">Nenhum caixa aberto no momento.</td></tr>`;
        }

        document.getElementById("abrirCaixaBtn").disabled = Boolean(caixaAberto);
        document.getElementById("fecharCaixaBtn").disabled = !caixaAberto;
    } catch (err) {
        console.error("Erro ao carregar caixa:", err);
        mostrarNotificacao(err.message || "Erro ao carregar caixa", "error");
    }
}

// Carregar movimentações
function carregarMovimentacoes() {
    const filtro = document.getElementById("filtroSelect").value;
    const movimentacoesFiltradas = filtro === "todos"
        ? movimentacoesCaixa
        : movimentacoesCaixa.filter(movimentacao => movimentacao.formaPagamento === filtro);

    if (movimentacoesFiltradas.length === 0) {
        tbodyHistorico.innerHTML = `<tr><td colspan="6">${
            filtro === "todos"
                ? "Nenhuma movimentação neste caixa."
                : `Nenhuma movimentação em ${filtro}.`
        }</td></tr>`;
        return;
    }

    tbodyHistorico.innerHTML = movimentacoesFiltradas.map(movimentacao => `
        <tr>
            <td>${movimentacao.pedidoId}</td>
            <td>${movimentacao.cliente || "-"}</td>
            <td>${movimentacao.itens?.map(i => `${i.descricao} x${i.quantidade}`).join(", ") || "-"}</td>
            <td>${formatarMoeda(movimentacao.valorRecebido)}</td>
            <td>${movimentacao.formaPagamento?.toUpperCase() || "-"}</td>
            <td>${new Date(movimentacao.data).toLocaleString()}</td>
        </tr>
    `).join("");
}

// Atualizar totais
function atualizarTotais(total = 0, totais = {}) {
    totalVendido.textContent = formatarMoeda(total);
    totaisPagamento.innerHTML = `
        <li>Dinheiro: ${formatarMoeda(totais.dinheiro)}</li>
        <li>PIX: ${formatarMoeda(totais.pix)}</li>
        <li>Cartão: ${formatarMoeda(totais.cartao)}</li>
        <li>Nota: ${formatarMoeda(totais.nota)}</li>
    `;
}


// Abrir caixa
document.getElementById("abrirCaixaBtn").addEventListener("click", async () => {
    try {
        const res = await fetch("http://localhost:3000/api/caixa/abrir", { method: "POST" });
        const data = await res.json();
        if (!res.ok) return mostrarNotificacao(data.msg || "Erro ao abrir caixa", "error");
        mostrarNotificacao(data.msg);
        await carregarCaixa();
    } catch (err) {
        console.error("Erro ao abrir caixa:", err);
        mostrarNotificacao("Erro ao abrir caixa", "error");
    }
});

// Fechar caixa
document.getElementById("fecharCaixaBtn").addEventListener("click", async () => {
    try {
        const res = await fetch("http://localhost:3000/api/caixa/fechar", { method: "POST" });
        const data = await res.json();
        if (!res.ok) return mostrarNotificacao(data.msg || "Erro ao fechar caixa", "error");
        mostrarNotificacao(`${data.msg}. Total recebido: ${formatarMoeda(data.totalVendido)}`);
        await carregarCaixa();
    } catch (err) {
        console.error("Erro ao fechar caixa:", err);
        mostrarNotificacao("Erro ao fechar caixa", "error");
    }
});

// Histórico de caixas
const historicoCaixasBtn = document.getElementById("historicoCaixasBtn");
const modalHistorico = document.getElementById("modalHistoricoCaixas");
const fecharModalHistorico = document.getElementById("fecharModalHistorico");
const tbodyHistoricoCaixas = document.querySelector("#tabelaHistoricoCaixas tbody");

historicoCaixasBtn.addEventListener("click", async () => {
    try {
        const resposta = await fetch("http://localhost:3000/api/caixa/historico");
        caixas = await resposta.json();
        if (!resposta.ok || !Array.isArray(caixas)) {
            throw new Error(caixas.msg || "Erro ao carregar histórico");
        }

        tbodyHistoricoCaixas.innerHTML = caixas.map(c => `
            <tr>
                <td>${c.caixaId}</td>
                <td>${c.status.toUpperCase()}</td>
                <td>${new Date(c.dataAbertura).toLocaleString()}</td>
                <td>${c.dataFechamento ? new Date(c.dataFechamento).toLocaleString() : "-"}</td>
                <td>${formatarMoeda(c.totalVendido)}</td>
                <td>${formatarMoeda(c.totaisPorPagamento.dinheiro)}</td>
                <td>${formatarMoeda(c.totaisPorPagamento.pix)}</td>
                <td>${formatarMoeda(c.totaisPorPagamento.cartao)}</td>
                <td>${formatarMoeda(c.totaisPorPagamento.nota)}</td>
                <td><button onclick="verPedidosDoCaixa(${c.caixaId})">Visualizar</button></td>
            </tr>
        `).join("");

        modalHistorico.style.display = "flex";
    } catch (err) {
        console.error("Erro ao carregar histórico de caixas:", err);
        mostrarNotificacao(err.message || "Erro ao carregar histórico", "error");
    }
});

fecharModalHistorico.addEventListener("click", () => {
    modalHistorico.style.display = "none";
});

function verPedidosDoCaixa(caixaId) {
    const caixa = caixas.find(c => c.caixaId === caixaId);
    if (!caixa) return;

    const tbody = document.querySelector("#pedidosDoCaixa tbody");
    const movimentacoes = caixa.movimentacoes || [];
    tbody.innerHTML = movimentacoes.length ? movimentacoes.map(movimentacao => `
        <tr>
            <td>${movimentacao.pedidoId}</td>
            <td>${movimentacao.cliente}</td>
            <td>${movimentacao.itens?.map(i => `${i.descricao} x${i.quantidade}`).join(", ") || "-"}</td>
            <td>${formatarMoeda(movimentacao.valorRecebido)}</td>
            <td>${movimentacao.formaPagamento?.toUpperCase() || "-"}</td>
            <td>${new Date(movimentacao.data).toLocaleString()}</td>
        </tr>
    `).join("") : `<tr><td colspan="6">Nenhuma movimentação neste caixa.</td></tr>`;

    document.getElementById("modalPedidosCaixa").style.display = "flex";
}

// Fechar modal pedidos
document.getElementById("fecharModalPedidos").addEventListener("click", () => {
    document.getElementById("modalPedidosCaixa").style.display = "none";
});

document.getElementById("voltarPedidos").addEventListener("click", () => {
    window.location.href = "index.html";
});

document.getElementById("irFaturamentoBtn").addEventListener("click", () => {
    window.location.href = "faturamento.html";
});

// Modal de vendas
const modalVendas = document.getElementById("modalVendas");
const verVendasBtn = document.getElementById("verVendasBtn");
const fecharModalVendas = document.getElementById("fecharModalVendas");

verVendasBtn.addEventListener("click", async () => {
    modalVendas.style.display = "flex";
    try {
        const res = await fetch("http://localhost:3000/api/caixaVendas");
        const data = await res.json();

        const renderResumo = (containerId, resumo) => {
            const container = document.getElementById(containerId);
            container.innerHTML = "";
            for (const [produto, info] of Object.entries(resumo)) {
                const li = document.createElement("li");
                li.textContent = `${produto} — ${info.quantidade} un — R$ ${info.valor.toFixed(2)}`;
                container.appendChild(li);
            }
        };

        renderResumo("vendasDia", data.dia || {});
        renderResumo("vendasSemana", data.semana || {});
        renderResumo("vendasMes", data.mes || {});


    } catch (err) {
        console.error("Erro ao carregar vendas:", err);
    }
});


fecharModalVendas.addEventListener("click", () => {
    modalVendas.style.display = "none";
});


const filtroSelect = document.getElementById("filtroSelect");

filtroSelect.addEventListener("change", carregarMovimentacoes);

// Configurações, backups e atualizações
const modalConfiguracoes = document.getElementById("modalConfiguracoes");
const statusAtualizacao = document.getElementById("statusAtualizacao");
const instalarAtualizacaoBtn = document.getElementById("instalarAtualizacaoBtn");
const progressoAtualizacao = document.getElementById("progressoAtualizacao");

function exibirStatusAtualizacao(status) {
    if (!status) return;
    ultimoStatusAtualizacao = status;
    statusAtualizacao.textContent = status.mensagem || "";
    statusAtualizacao.style.color = status.estado === "erro" ? "#dc2626" : "#334155";
    instalarAtualizacaoBtn.style.display = status.estado === "pronto" ? "inline-block" : "none";

    if (status.estado === "baixando" && Number.isFinite(status.percentual)) {
        progressoAtualizacao.style.display = "block";
        progressoAtualizacao.querySelector("div").style.width = `${status.percentual}%`;
    } else {
        progressoAtualizacao.style.display = "none";
    }
}

async function carregarConfiguracoes() {
    if (!ipcSistema) {
        document.getElementById("versaoSistema").textContent = "modo navegador";
        statusAtualizacao.textContent = "Abra esta tela pelo aplicativo instalado para gerenciar atualizações e backups.";
        document.querySelectorAll(".configuracao-acoes button").forEach(botao => botao.disabled = true);
        return;
    }

    try {
        const info = await ipcSistema.invoke("system:get-info");
        document.getElementById("versaoSistema").textContent = info.versao;
        document.getElementById("caminhoBanco").textContent = info.banco;
        document.getElementById("caminhoBackups").textContent = info.backups.pasta;
        document.getElementById("ultimoBackup").textContent = info.backups.ultimo
            ? `Último backup: ${new Date(info.backups.ultimo.data).toLocaleString()} (${info.backups.quantidade} salvos)`
            : "Nenhum backup encontrado.";
        exibirStatusAtualizacao(ultimoStatusAtualizacao || info.atualizacao || {
            estado: info.instalado ? "aguardando" : "desenvolvimento",
            mensagem: info.instalado ? "Clique para verificar se existe uma nova versão." : "Atualizações disponíveis após instalar o aplicativo."
        });
    } catch (error) {
        statusAtualizacao.textContent = `Erro ao carregar configurações: ${error.message}`;
    }
}

if (ipcSistema) {
    ipcSistema.on("system:update-status", (_evento, status) => exibirStatusAtualizacao(status));
}

document.getElementById("abrirConfiguracoesBtn").addEventListener("click", async () => {
    modalConfiguracoes.style.display = "flex";
    await carregarConfiguracoes();
});

document.getElementById("fecharConfiguracoesBtn").addEventListener("click", () => {
    modalConfiguracoes.style.display = "none";
});

document.getElementById("verificarAtualizacaoBtn").addEventListener("click", async () => {
    if (!ipcSistema) return;
    exibirStatusAtualizacao({ estado: "verificando", mensagem: "Verificando atualizações..." });
    try {
        const status = await ipcSistema.invoke("system:check-updates");
        if (status) exibirStatusAtualizacao(status);
    } catch (error) {
        exibirStatusAtualizacao({ estado: "erro", mensagem: `Erro ao verificar: ${error.message}` });
    }
});

instalarAtualizacaoBtn.addEventListener("click", () => {
    if (ipcSistema) ipcSistema.invoke("system:install-update");
});

document.getElementById("criarBackupBtn").addEventListener("click", async event => {
    if (!ipcSistema) return;
    const botao = event.currentTarget;
    botao.disabled = true;
    botao.textContent = "Criando backup...";
    try {
        const resultado = await ipcSistema.invoke("system:create-backup");
        mostrarNotificacao(`Backup salvo em ${resultado.caminho}`);
        await carregarConfiguracoes();
    } catch (error) {
        mostrarNotificacao(`Erro no backup: ${error.message}`, "error");
    } finally {
        botao.disabled = false;
        botao.textContent = "Fazer backup agora";
    }
});

document.getElementById("abrirPastaBackupsBtn").addEventListener("click", () => {
    if (ipcSistema) ipcSistema.invoke("system:open-backups");
});

document.getElementById("importarBancoBtn").addEventListener("click", async () => {
    if (!ipcSistema) return;
    try {
        await ipcSistema.invoke("system:import-database");
    } catch (error) {
        mostrarNotificacao(`Erro ao importar banco: ${error.message}`, "error");
    }
});




window.addEventListener("DOMContentLoaded", carregarCaixa);
