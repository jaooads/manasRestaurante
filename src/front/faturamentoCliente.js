(() => {
    const campo = id => document.getElementById(id);
    const endpoint = `${API}/caixa/faturamento/clientes`;
    const form = campo("faturamentoClienteForm");
    const busca = campo("pesquisaClienteFaturamento");
    const seletor = campo("clienteFaturamento");
    const inicio = campo("inicioClienteFaturamento");
    const fim = campo("fimClienteFaturamento");
    const consultar = campo("consultarClienteFaturamento");
    const resultado = campo("resultadoClienteFaturamento");
    const mensagem = campo("mensagemClienteFaturamento");
    const visualizar = campo("visualizarClientePdf");
    const baixar = campo("baixarClientePdf");
    const dialogo = campo("previewClientePdf");
    const iframe = campo("documentoClientePdf");
    const brl = centavos => moeda(centavos / 100);
    const normalizar = nome => nome.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
    let clientes = [];
    let consultaAtual;
    let pdfAtual;
    let ocupado = false;

    async function requisitar(url) {
        const resposta = await fetch(url);
        if (resposta.ok) return resposta;
        const erro = await resposta.json().catch(() => ({}));
        throw new Error(erro.msg || "Não foi possível concluir a operação.");
    }

    function mostrarClientes() {
        const selecionado = seletor.value;
        const termo = normalizar(busca.value.trim());
        const encontrados = clientes.filter(cliente => normalizar(cliente.nome).includes(termo));
        seletor.replaceChildren(new Option(encontrados.length ? "Selecione um cliente" : "Nenhum cliente encontrado", ""));
        for (const cliente of encontrados) seletor.add(new Option(`${cliente.nome} (#${cliente.id})`, cliente.id));
        if (encontrados.some(cliente => String(cliente.id) === selecionado)) seletor.value = selecionado;
        seletor.disabled = !encontrados.length;
        consultar.disabled = !encontrados.length;
    }

    function escreverTabela(id, registros, colunas, textoVazio) {
        const tabela = campo(id);
        tabela.replaceChildren();
        if (!registros.length) {
            const celula = tabela.insertRow().insertCell();
            celula.colSpan = colunas;
            celula.className = "vazio";
            celula.textContent = textoVazio;
            return;
        }
        const fragmento = document.createDocumentFragment();
        for (const valores of registros) {
            const linha = document.createElement("tr");
            for (const valor of valores) linha.insertCell().textContent = valor;
            fragmento.append(linha);
        }
        tabela.append(fragmento);
    }

    function renderizar(dados) {
        campo("identificacaoClienteFaturamento").textContent = `${dados.cliente.nome} · ${dataFormatada(dados.dataInicio)} a ${dataFormatada(dados.dataFim)}`;
        const { pedidos, itens, total, recebido, emAberto } = dados.resumo;
        const resumo = campo("resumoClienteFaturamento");
        resumo.replaceChildren();
        for (const [label, valor] of [["Pedidos", pedidos], ["Itens consumidos", itens], ["Total faturado", brl(total)], ["Recebido", brl(recebido)], ["Saldo em aberto", brl(emAberto)]]) {
            const grupo = document.createElement("div");
            const termo = document.createElement("dt");
            const descricao = document.createElement("dd");
            termo.textContent = label;
            descricao.textContent = valor;
            grupo.append(termo, descricao);
            resumo.append(grupo);
        }

        escreverTabela("linhasClienteFaturamento", dados.linhas.map(linha => [
            dataFormatada(linha.data), linha.descricao, linha.quantidade ?? "—",
            linha.unitario === null ? "—" : brl(linha.unitario), brl(linha.total)
        ]), 5, "Nenhum consumo no período.");
        escreverTabela("linhasPedidosClienteFaturamento", dados.pedidos.map(pedido => [
            `#${pedido.id}`, dataFormatada(pedido.data), nomesStatus[pedido.status],
            brl(pedido.total), brl(pedido.recebido), brl(pedido.emAberto)
        ]), 6, "Nenhum pedido no período.");
        campo("pedidosClienteFaturamento").open = false;
        resultado.hidden = false;
    }

    busca.addEventListener("input", mostrarClientes);
    form.addEventListener("input", () => fim.setCustomValidity(""));
    form.addEventListener("submit", async evento => {
        evento.preventDefault();
        if (ocupado || !seletor.value) return;
        if (inicio.value > fim.value) {
            fim.setCustomValidity("Informe uma data final igual ou posterior à inicial.");
            fim.reportValidity();
            return;
        }
        if (pdfAtual) URL.revokeObjectURL(pdfAtual.url);
        pdfAtual = undefined;
        consultaAtual = undefined;
        ocupado = true;
        resultado.hidden = true;
        for (const campoForm of form.elements) campoForm.disabled = true;
        mensagem.textContent = "Consultando faturamento…";
        const base = `${endpoint}/${seletor.value}`;
        const periodo = new URLSearchParams({ dataInicio: inicio.value, dataFim: fim.value });
        try {
            const resposta = await requisitar(`${base}?${periodo}`);
            renderizar(await resposta.json());
            consultaAtual = `${base}/pdf?${periodo}`;
            mensagem.textContent = "";
        } catch (erro) {
            mensagem.textContent = erro.message;
        } finally {
            ocupado = false;
            for (const campoForm of form.elements) campoForm.disabled = false;
        }
    });

    async function abrirPdf(download) {
        if (!consultaAtual || ocupado) return;
        ocupado = true;
        consultar.disabled = visualizar.disabled = baixar.disabled = busca.disabled = true;
        mensagem.textContent = "Preparando PDF…";
        try {
            if (!pdfAtual) {
                const resposta = await requisitar(consultaAtual);
                const nome = resposta.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1];
                pdfAtual = { url: URL.createObjectURL(await resposta.blob()), nome: nome || "faturamento.pdf" };
            }
            if (download) {
                const link = document.createElement("a");
                link.href = pdfAtual.url;
                link.download = pdfAtual.nome;
                link.click();
            } else {
                iframe.src = pdfAtual.url;
                dialogo.showModal();
            }
            mensagem.textContent = "";
        } catch (erro) {
            mensagem.textContent = erro.message;
        } finally {
            ocupado = false;
            consultar.disabled = visualizar.disabled = baixar.disabled = busca.disabled = false;
        }
    }

    visualizar.addEventListener("click", () => abrirPdf(false));
    baixar.addEventListener("click", () => abrirPdf(true));
    dialogo.addEventListener("close", () => iframe.removeAttribute("src"));
    window.addEventListener("DOMContentLoaded", async () => {
        const hoje = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(new Date());
        inicio.value = `${hoje.slice(0, 7)}-01`;
        fim.value = hoje;
        mensagem.textContent = "Carregando clientes…";
        try {
            clientes = await (await requisitar(endpoint)).json();
            mostrarClientes();
            mensagem.textContent = "";
        } catch (erro) {
            mensagem.textContent = erro.message;
        }
    });
})();
