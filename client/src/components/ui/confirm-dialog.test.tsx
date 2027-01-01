// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createDefaultPresellConfig, type PresellButton, type PresellConfig, transformDefaults } from "@shared/presell";
import { ConfirmProvider, useConfirm } from "./confirm-dialog";
import { ButtonsEditor } from "../presell/CollectionEditors";

afterEach(() => cleanup());

const testButton: PresellButton = {
  id: "btn-teste",
  internalName: "Botão de teste",
  title: "Fale comigo",
  description: "",
  url: "https://example.com/contato", destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", audience: "all", showFrom: "", showUntil: "",
  icon: "arrow", iconMode: "library", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", ...transformDefaults("image"), ...transformDefaults("iconImage"),
  iconPosition: "right", cardBlur: 0,
  enabled: true,
  visible: true,
  openInNewTab: true,
  inheritGlobalBackground: true, featured: false, autoClick: false, autoClickSeconds: 5,
  style: {
    backgroundType: "gradient",
    backgroundColor: "#6366F1",
    gradientStart: "#6366F1",
    gradientEnd: "#8B5CF6",
    textColor: "#21132c",
    width: "full",
    height: 46,
    fontSize: 13,
    fontWeight: 700,
    borderRadius: 10,
    borderColor: "#27272A",
    borderWidth: 1,
    shadow: 16,
    glow: 12,
    animation: "none",
    marginTop: 0,
    marginBottom: 0,
  },
};

function Harness() {
  const [config, setConfig] = useState<PresellConfig>(() => ({ ...createDefaultPresellConfig(), buttons: [testButton] }));
  return (
    <ConfirmProvider>
      <ButtonsEditor config={config} setConfig={setConfig} />
    </ConfirmProvider>
  );
}

async function openDeleteDialog() {
  fireEvent.click(screen.getByRole("button", { name: "Excluir bloco" }));
  return screen.findByRole("alertdialog");
}

describe("ConfirmProvider", () => {
  it("abre o diálogo embutido e exclui o botão ao confirmar", async () => {
    render(<Harness />);
    expect(screen.getByText("Fale comigo")).toBeTruthy();

    const dialog = await openDeleteDialog();
    expect(dialog.textContent).toContain("Excluir o botão “Botão de teste” desta presell?");
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirmar" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await screen.findByText("Não há botão nesta presell. Adicione apenas destinos que você configurou.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByText("Fale comigo")).toBeNull();
  });

  it("mantém o botão ao cancelar", async () => {
    render(<Harness />);
    await openDeleteDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("Fale comigo")).toBeTruthy();
  });

  it("fecha com Escape sem excluir", async () => {
    render(<Harness />);
    await openDeleteDialog();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByText("Fale comigo")).toBeTruthy();
  });

  it("useConfirm fora do provider lança erro", () => {
    function NoProvider() {
      useConfirm();
      return null;
    }
    expect(() => render(<NoProvider />)).toThrow("useConfirm deve ser usado dentro de <ConfirmProvider>");
  });
});
