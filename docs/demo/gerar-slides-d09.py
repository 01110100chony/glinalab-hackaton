"""Gera a alternativa pública ao pitch a partir das capturas versionadas."""

from pathlib import Path

import pymupdf as fitz


HERE = Path(__file__).resolve().parent
WIDTH, HEIGHT = 1200, 675
DEMO = "https://glinalab-hackaton-production.up.railway.app/"
REPO = "https://github.com/01110100chony/glinalab-hackaton"
DOCS = REPO + "/blob/main/docs/"
G1 = "https://sepolia.etherscan.io/tx/0xae36dd0c56fa02af17ae2c0c2ea435b6e334bf2679fed52a7e3b323b56ba0c0d"
G2 = "https://sepolia.etherscan.io/tx/0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd"


def rgb(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4))


BG, PANEL, LINE, WHITE, SUB, JADE, ICE = map(
    rgb, ("081310", "14251F", "355348", "EEF8F1", "BBD1C7", "AEE5C8", "B5DCF3")
)


def text(page, x, y, w, h, value, size=22, color=WHITE, bold=False):
    box = fitz.Rect(x, y, x + w, y + h)
    spare = page.insert_textbox(box, value, fontname="hebo" if bold else "helv", fontsize=size,
                                color=color, lineheight=1.20)
    if spare < 0:
        raise ValueError(f"Texto excede a caixa na página {page.number + 1} por {-spare:.1f} pt: {value}")


def panel(page, x, y, w, h, fill=PANEL):
    page.draw_rect(fitz.Rect(x, y, x + w, y + h), color=LINE, fill=fill, width=1)


def button(page, x, y, w, label, target, primary=False):
    panel(page, x, y, w, 38, JADE if primary else PANEL)
    text(page, x + 12, y + 8, w - 22, 25, label, 15, BG if primary else JADE, True)
    page.insert_link({"kind": fitz.LINK_URI, "from": fitz.Rect(x, y, x + w, y + 38), "uri": target})


def figure(page, x, y, w, h, file, caption):
    panel(page, x, y, w, h, BG)
    page.insert_image(fitz.Rect(x + 1, y + 1, x + w - 1, y + h - 1),
                      filename=HERE / "screenshots" / file, keep_proportion=True)
    text(page, x, y + h + 8, w, 24, caption, 13, SUB)


def slide(doc, kicker):
    page = doc.new_page(width=WIDTH, height=HEIGHT)
    page.draw_rect(page.rect, fill=BG, width=0)
    page.draw_rect(fitz.Rect(0, 0, WIDTH, 5), fill=JADE, width=0)
    text(page, 64, 39, 1072, 25, kicker, 14, JADE, True)
    page.draw_line(fitz.Point(64, 637), fitz.Point(1136, 637), LINE, width=1)
    text(page, 64, 647, 800, 20, "LapLlace | Hacklab Glina 2026 | EURf e USDf fictícios na Sepolia", 11, SUB)
    text(page, 1092, 647, 44, 20, f"{page.number + 1} / 6", 11, SUB, True)
    return page


def create():
    doc = fitz.open()
    doc.set_metadata({"title": "LapLlace | Desafio 09", "author": "Equipe LapLlace",
                      "subject": "Demonstração, recibos em Sepolia e decisões auditáveis"})

    page = slide(doc, "HACKLAB GLINA 2026  /  DESAFIO 09")
    text(page, 64, 112, 430, 123, "LapLlace", 70, WHITE, True)
    text(page, 66, 237, 430, 118, "Regras no ativo.\nEvidência no navegador.", 35, JADE, True)
    text(page, 66, 377, 420, 134, "Um mercado permissionado de ativos fictícios com transferências explicáveis, liquidação atômica e revisão de políticas.", 24, SUB)
    figure(page, 521, 115, 615, 428, "xml-01-resposta-pt-1440.png", "Início da demo pública | resposta com fonte e registro auditável")
    button(page, 66, 542, 165, "Abrir demo pública", DEMO, True)

    page = slide(doc, "01  /  TRANSFERIR")
    text(page, 64, 89, 1072, 75, "O saldo é só o começo", 47, WHITE, True)
    text(page, 64, 172, 450, 96, "O próprio ativo verifica habilitação, carência, concentração por grupo e jurisdição.", 23, SUB)
    panel(page, 64, 279, 415, 175)
    text(page, 84, 301, 375, 52, "30 EURf confirmados", 31, JADE, True)
    text(page, 84, 361, 375, 74, "Remetente 150 para 120 EURf\nDestino 100 para 130 EURf\nRegistro público de 02/12 na Sepolia", 17, WHITE)
    text(page, 64, 471, 428, 72, "O bloqueio à direita é uma consulta. A reversão controlada tem prova em simulação.", 19, SUB)
    figure(page, 512, 179, 624, 417, "release-g1-consulta-bloqueada-1440.png", "Consulta pública de jurisdição na Sepolia | bloco 12.259.594")
    button(page, 64, 557, 198, "Recibo da transferência", G1)
    button(page, 273, 557, 166, "Consultar regras", DEMO + "?view=transfer")

    page = slide(doc, "02  /  MERCADO")
    text(page, 64, 89, 1072, 80, "Uma liquidação. Três transferências.", 46, WHITE, True)
    text(page, 64, 174, 1072, 69, "Oferta, proposta, duas autorizações e aceite pela interface pública. Os cinco recibos do lote 0712 conferem na Sepolia.", 22, SUB)
    legs = (("30 EURf", "Vendedor entrega ao comprador"), ("31,6932 USDf", "Comprador paga ao vendedor"),
            ("0,6468 USDf", "Comprador paga à tesouraria"))
    for index, (value, label) in enumerate(legs):
        x = 64 + index * 365
        panel(page, x, 274, 342, 170)
        text(page, x + 18, 312, 306, 62, value, 35, JADE, True)
        text(page, x + 18, 391, 306, 44, label, 17, WHITE)
    text(page, 64, 474, 1072, 54, "O comprador paga 32,34 USDf. As três pernas constam no mesmo recibo.", 22, SUB)
    button(page, 64, 556, 166, "Recibo do aceite", G2, True)
    button(page, 242, 556, 179, "Todos os recibos", DOCS + "evidence/s02-gas.md#e11--aceite-g2-do-lote-0712")
    button(page, 433, 556, 188, "Passaporte G2", DEMO + "?view=passport&operation=g2-0712")

    page = slide(doc, "03  /  CONSULTOR DE POLÍTICAS")
    text(page, 64, 88, 1072, 80, "Da intenção à evidência auditável", 46, WHITE, True)
    text(page, 64, 185, 408, 139, "No ensaio com GPT-6 Luna e Decision 1.1, a candidata propôs reduzir o teto de EURf de 25% para 10%.", 23, SUB)
    text(page, 64, 329, 408, 126, "A pessoa revisa a proposta, compara impactos locais e exporta um registro com versão, fontes e digest.", 23, WHITE)
    text(page, 64, 466, 416, 70, "Consultivo. A ativação exige autorização separada.", 20, SUB)
    figure(page, 505, 178, 631, 418, "xml-02-proposta-pt-1440.png", "Candidata real de política | referência Sepolia e configuração proposta")
    button(page, 64, 554, 174, "Testar XML na demo", DEMO + "?view=home")
    button(page, 250, 554, 164, "Conferir a prova", DOCS + "evidence/consultant-xml-railway.md")

    page = slide(doc, "04  /  EVIDÊNCIAS E ALCANCE")
    text(page, 64, 89, 1072, 77, "De onde vem cada prova", 46, WHITE, True)
    entries = (
        ("Sepolia", "Transferência G1 e liquidação G2 confirmadas nos recibos públicos."),
        ("Consulta e simulação", "O bloqueio preventivo está na demo. A negativa controlada aguarda autorização de envio."),
        ("Anvil e cenário local", "Guarda de emissão do piloto de lastro e comparação de políticas."),
        ("Railway", "Ensaio do consultor e do XML em 0510e6f. O release 33b7c5c inclui o Passaporte de leitura."),
    )
    for index, (label, description) in enumerate(entries):
        y = 180 + index * 83
        panel(page, 64, y, 1072, 70)
        text(page, 84, y + 19, 275, 40, label, 20, ICE, True)
        text(page, 363, y + 11, 753, 57, description, 19, WHITE)
    button(page, 64, 543, 222, "Abrir matriz de evidências", DOCS + "evidence/d09-delivery-evidence.md")

    page = slide(doc, "05  /  EXPERIMENTE NO NAVEGADOR")
    text(page, 64, 88, 1072, 79, "Confira o veredito. Abra o recibo.", 46, WHITE, True)
    steps = ("Em Transferir, consulte o destinatário permitido e a rota bloqueada.",
             "Em Mercado, abra a prova de liquidação e confira os valores.",
             "Em Início, importe o exemplo XML, revise a proposta e exporte.",
             "Alterne PT-BR e English ao lado do seletor de aparência.")
    for index, step in enumerate(steps, 1):
        y = 187 + (index - 1) * 59
        text(page, 64, y, 48, 42, f"{index:02d}", 22, JADE, True)
        text(page, 112, y, 1000, 43, step, 22, WHITE)
    text(page, 64, 433, 1072, 73, "Consultas públicas e provas dispensam vagas. A escrita G1 usa as reservas da banca. O Mercado tem vagas públicas finitas até 07/12, às 23h59 em Brasília.", 20, SUB)
    button(page, 64, 531, 168, "Abrir a demo", DEMO, True)
    button(page, 244, 531, 190, "Abrir guia da banca", DOCS + "demo/submissao-d09.md#guia-rápido-de-avaliação")
    button(page, 447, 531, 172, "Ver código-fonte", REPO)
    text(page, 64, 582, 1072, 30, "glinalab-hackaton-production.up.railway.app", 16, JADE)
    return doc


if __name__ == "__main__":
    with create() as deck:
        deck.save(HERE / "slides-d09.pdf", garbage=4, deflate=True)
