import type { Dispatch, SetStateAction } from "react";
import type { PresellConfig } from "@shared/presell";

export type ConfigSetter = Dispatch<SetStateAction<PresellConfig>>;

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function duplicateId(): string {
  return globalThis.crypto.randomUUID();
}

export function validatePublicLink(value: string): string | null {
  if (!value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:", "mailto:", "tel:"].includes(url.protocol)) return "Use um link HTTP, HTTPS, email ou telefone.";
    if (url.username || url.password) return "Links não podem conter credenciais.";
    return null;
  } catch {
    return "Digite uma URL completa e válida.";
  }
}

export const socialNetworkOptions = [
  { value: "instagram", label: "Instagram" },
  { value: "telegram", label: "Telegram" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "tiktok", label: "TikTok" },
  { value: "youtube", label: "YouTube" },
  { value: "x", label: "X" },
  { value: "facebook", label: "Facebook" },
  { value: "spotify", label: "Spotify" }, { value: "twitch", label: "Twitch" },
  { value: "pinterest", label: "Pinterest" }, { value: "linkedin", label: "LinkedIn" },
  { value: "snapchat", label: "Snapchat" }, { value: "threads", label: "Threads" },
  { value: "discord", label: "Discord" }, { value: "onlyfans", label: "OnlyFans" },
  { value: "privacy", label: "Privacy" }, { value: "email", label: "E-mail" },
  { value: "website", label: "Website" },
  { value: "custom", label: "Link personalizado" },
] as const;

export const sectionTitles: Record<PresellConfig["layout"]["sectionOrder"][number], string> = {
  status: "Status",
  avatar: "Foto de perfil",
  name: "Nome principal",
  handle: "Handle",
  subtitle: "Subtítulo",
  description: "Descrição",
  socials: "Redes sociais",
  buttons: "Botões",
  helper: "Texto auxiliar",
  highlights: "Destaques",
  blocks: "Blocos",
  footer: "Rodapé",
};
