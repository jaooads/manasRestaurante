const statusCaixa = document.getElementById("statusCaixa");
const totalVendido = document.getElementById("totalVendido");
const totaisPagamento = document.getElementById("totaisPagamento");
const tbodyHistorico = document.querySelector("#historicoCaixa tbody");
const ipcSistema = typeof require === "function" ? require("electron").ipcRenderer : null;

let caixaAberto = null;
let caixas = [];
let ultimoStatusAtualizacao = null;

function formasDoPedido(pedido) {
    if (pedido.pagamentos?.length) {
        return [...new Set(pedido.pagamentos.map(p => p.formaPagamento.toUpperCase()))].join(" + ");
    }
    return pedido.formaPagamento?.toUpperCase() || "-";
}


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
        const res = await fetch("http://localhost:3000/api/caixas");
        const data = await res.json();
        caixaAberto = data.find(c => !c.dataFechamento);

        if (caixaAberto) {
            statusCaixa.textContent = `Aberto em ${new Date(caixaAberto.dataAbertura).toLocaleString()}`;
            statusCaixa.style.color = "#10b981";
            carregarMovimentacoes();
        } else {
            statusCaixa.textContent = "Fechado";
            statusCaixa.style.color = "#ef4444";
            tbodyHistorico.innerHTML = `<tr><td colspan="6">Nenhum caixa aberto no momento.</td></tr>`;
        }
    } catch (err) {
        console.error("Erro ao carregar caixa:", err);
    }
}

// Carregar movimentações
async function carregarMovimentacoes() {
    try {
        const res = await fetch("http://localhost:3000/api/pedidos");
        const pedidos = await res.json();

        const pedidosDoCaixa = pedidos.filter(p => new Date(p.data) >= new Date(caixaAberto.dataAbertura));

        if (pedidosDoCaixa.length === 0) {
            tbodyHistorico.innerHTML = `<tr><td colspan="6">Nenhuma movimentação neste caixa.</td></tr>`;
            totalVendido.textContent = "R$ 0,00";
            return;
        }

        tbodyHistorico.innerHTML = pedidosDoCaixa.map(p => `
            <tr>
                <td>${p.id}</td>
                <td>${p.Cliente?.nome || "-"}</td>
                <td>${p.itens?.map(i => `${i.descricao} x${i.quantidade}`).join(", ") || "-"}</td>
                <td>R$ ${p.total.toFixed(2)}</td>
                <td>${formasDoPedido(p)}</td>
                <td>${new Date(p.data).toLocaleString()}</td>
            </tr>
        `).join("");

        atualizarTotais(pedidosDoCaixa);
    } catch (err) {
        console.error("Erro ao carregar movimentações:", err);
    }
}

// Atualizar totais
function atualizarTotais(pedidos) {
    let total = 0, totalDinheiro = 0, totalPix = 0, totalCartao = 0, totalNota = 0;

    pedidos.forEach(p => {
        if (p.status === "pago") {
            total += p.total;
            if (p.pagamentos?.length) {
                p.pagamentos.forEach(pg => {
                    if (pg.formaPagamento === "dinheiro") totalDinheiro += Number(pg.valor);
                    if (pg.formaPagamento === "pix") totalPix += Number(pg.valor);
                    if (pg.formaPagamento === "cartao") totalCartao += Number(pg.valor);
                    if (pg.formaPagamento === "nota") totalNota += Number(pg.valor);
                });
            } else {
                if (p.formaPagamento === "dinheiro") totalDinheiro += p.total;
                if (p.formaPagamento === "pix") totalPix += p.total;
                if (p.formaPagamento === "cartao") totalCartao += p.total;
                if (p.formaPagamento === "nota") totalNota += p.total;
            }
        }
    });

    totalVendido.textContent = `R$ ${total.toFixed(2)}`;
    totaisPagamento.innerHTML = `
        <li>Dinheiro: R$ ${totalDinheiro.toFixed(2)}</li>
        <li>PIX: R$ ${totalPix.toFixed(2)}</li>
        <li>Cartão: R$ ${totalCartao.toFixed(2)}</li>
        <li>Nota: R$ ${totalNota.toFixed(2)}</li>
    `;
}


// Abrir caixa
document.getElementById("abrirCaixaBtn").addEventListener("click", async () => {
    try {
        const res = await fetch("http://localhost:3000/api/caixa/abrir", { method: "POST" });
        const data = await res.json();
        mostrarNotificacao(data.msg);
        carregarCaixa();
    } catch (err) {
        console.error("Erro ao abrir caixa:", err);
    }
});

// Fechar caixa
document.getElementById("fecharCaixaBtn").addEventListener("click", async () => {
    try {
        const res = await fetch("http://localhost:3000/api/caixa/fechar", { method: "POST" });
        const data = await res.json();
        mostrarNotificacao(`${data.msg}. Total vendido: R$ ${data.totalVendido.toFixed(2)}`);
        carregarCaixa();
    } catch (err) {
        console.error("Erro ao fechar caixa:", err);
    }
});

// Histórico de caixas
const historicoCaixasBtn = document.getElementById("historicoCaixasBtn");
const modalHistorico = document.getElementById("modalHistoricoCaixas");
const fecharModalHistorico = document.getElementById("fecharModalHistorico");
const tbodyHistoricoCaixas = document.querySelector("#tabelaHistoricoCaixas tbody");

historicoCaixasBtn.addEventListener("click", async () => {
    try {
        caixas = await fetch("http://localhost:3000/api/caixa/historico").then(res => res.json());

        tbodyHistoricoCaixas.innerHTML = caixas.map(c => `
            <tr>
                <td>${c.caixaId}</td>
                <td>${c.status.toUpperCase()}</td>
                <td>${new Date(c.dataAbertura).toLocaleString()}</td>
                <td>${c.dataFechamento ? new Date(c.dataFechamento).toLocaleString() : "-"}</td>
                <td>R$ ${c.totalVendido.toFixed(2)}</td>
                <td>R$ ${c.totaisPorPagamento.dinheiro.toFixed(2)}</td>
                <td>R$ ${c.totaisPorPagamento.pix.toFixed(2)}</td>
                <td>R$ ${c.totaisPorPagamento.cartao.toFixed(2)}</td>
                <td><button onclick="verPedidosDoCaixa(${c.caixaId})">Visualizar</button></td>
            </tr>
        `).join("");

        modalHistorico.style.display = "flex";
    } catch (err) {
        console.error("Erro ao carregar histórico de caixas:", err);
    }
});

fecharModalHistorico.addEventListener("click", () => {
    modalHistorico.style.display = "none";
});

function verPedidosDoCaixa(caixaId) {
    const caixa = caixas.find(c => c.caixaId === caixaId);
    if (!caixa) return;

    const tbody = document.querySelector("#pedidosDoCaixa tbody");
    tbody.innerHTML = caixa.pedido.map(p => `
        <tr>
            <td>${p.id}</td>
            <td>${p.cliente}</td>
            <td>${p.itens?.map(i => `${i.descricao} x${i.quantidade}`).join(", ") || "-"}</td>
            <td>R$ ${p.total.toFixed(2)}</td>
            <td>${formasDoPedido(p)}</td>
            <td>${new Date(p.data).toLocaleString()}</td>
        </tr>
    `).join("");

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

filtroSelect.addEventListener("change", async () => {
    try {
        const res = await fetch("http://localhost:3000/api/pedidos");
        const pedidos = await res.json();
        const pedidosDoCaixa = pedidos.filter(p => new Date(p.data) >= new Date(caixaAberto.dataAbertura));

        const filtro = filtroSelect.value;
        const pedidosFiltrados = filtro === "todos"
            ? pedidosDoCaixa
            : pedidosDoCaixa.filter(p => p.formaPagamento === filtro || p.pagamentos?.some(pg => pg.formaPagamento === filtro));

        if (pedidosFiltrados.length === 0) {
            tbodyHistorico.innerHTML = `<tr><td colspan="6">Nenhuma movimentação com ${filtro === "todos" ? "qualquer" : filtro}.</td></tr>`;
            return;
        }

        tbodyHistorico.innerHTML = pedidosFiltrados.map(p => `
            <tr>
                <td>${p.id}</td>
                <td>${p.Cliente?.nome || "-"}</td>
                <td>${p.itens?.map(i => `${i.descricao} x${i.quantidade}`).join(", ") || "-"}</td>
                <td>R$ ${p.total.toFixed(2)}</td>
                <td>${formasDoPedido(p)}</td>
                <td>${new Date(p.data).toLocaleString()}</td>
            </tr>
        `).join("");
    } catch (err) {
        console.error("Erro ao filtrar pedidos:", err);
    }
});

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
