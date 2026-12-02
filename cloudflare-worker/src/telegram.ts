/** Minimal Telegram Bot API client for Cloudflare Workers (messages, menus, files). */

import type { InlineMarkup } from "./renderer.js";

export interface TelegramBotCommand {
  command: string;
  description: string;
}

export interface TelegramMessage {
  message_id: number;
  chat: { id: number };
  from?: { id: number; username?: string };
  text?: string;
  document?: {
    file_id: string;
    file_name?: string;
    file_size?: number;
  };
}

export interface TelegramCallbackQuery {
  id: string;
  from: { id: number; username?: string };
  data?: string;
  message?: TelegramMessage;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export class TelegramClient {
  private readonly baseUrl: string;
  private readonly fileBaseUrl: string;

  constructor(token: string) {
    this.baseUrl = `https://api.telegram.org/bot${token}`;
    this.fileBaseUrl = `https://api.telegram.org/file/bot${token}`;
  }

  async sendMessage(
    chatId: number,
    text: string,
    replyMarkup?: InlineMarkup,
  ): Promise<TelegramMessage | null> {
    const res = await this.call<TelegramMessage>("sendMessage", {
      chat_id: chatId,
      text: text.slice(0, 4090),
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
    return res.ok ? res.result : null;
  }

  async editMessageText(
    chatId: number,
    messageId: number,
    text: string,
    replyMarkup?: InlineMarkup,
  ): Promise<{ ok: boolean; notModified?: boolean; retryAfter?: number }> {
    const res = await this.call<TelegramMessage>("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: text.slice(0, 4090),
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: replyMarkup ?? { inline_keyboard: [] },
    });
    if (res.ok) return { ok: true };
    const desc = (res.description ?? "").toLowerCase();
    if (desc.includes("message is not modified")) {
      return { ok: true, notModified: true };
    }
    return { ok: false, retryAfter: res.retry_after };
  }

  async editReplyMarkup(
    chatId: number,
    messageId: number,
    replyMarkup?: InlineMarkup,
  ): Promise<void> {
    await this.call("editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: replyMarkup ?? { inline_keyboard: [] },
    });
  }

  async answerCallbackQuery(
    callbackQueryId: string,
    text?: string,
    showAlert = false,
  ): Promise<void> {
    await this.call("answerCallbackQuery", {
      callback_query_id: callbackQueryId,
      ...(text ? { text: text.slice(0, 190) } : {}),
      show_alert: showAlert,
    });
  }

  async sendDocumentText(
    chatId: number,
    filename: string,
    content: string,
    caption?: string,
  ): Promise<void> {
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append("document", new Blob([content], { type: "text/plain" }), filename);
    if (caption) {
      form.append("caption", caption);
    }
    await fetch(`${this.baseUrl}/sendDocument`, {
      method: "POST",
      body: form,
    });
  }

  async sendDocumentBlob(
    chatId: number,
    file: Blob,
    filename: string,
    caption?: string,
  ): Promise<{ ok: boolean; description?: string }> {
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append("document", file, filename);
    if (caption) {
      form.append("caption", caption.slice(0, 1000));
    }
    const resp = await fetch(`${this.baseUrl}/sendDocument`, { method: "POST", body: form });
    const json = (await resp.json()) as { ok: boolean; description?: string };
    return { ok: json.ok, description: json.description };
  }

  async sendPhoto(
    chatId: number,
    photo: Blob,
    filename: string,
    caption?: string,
  ): Promise<{ ok: boolean; description?: string }> {
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append("photo", photo, filename);
    if (caption) {
      form.append("caption", caption.slice(0, 1000));
    }
    const resp = await fetch(`${this.baseUrl}/sendPhoto`, { method: "POST", body: form });
    const json = (await resp.json()) as { ok: boolean; description?: string };
    if (json.ok) return { ok: true };

    // Fallback to sendDocument for ultra-tall screenshots rejected by Telegram photo dimensions
    const docForm = new FormData();
    docForm.append("chat_id", String(chatId));
    docForm.append("document", photo, filename);
    if (caption) {
      docForm.append("caption", caption.slice(0, 1000));
    }
    const docResp = await fetch(`${this.baseUrl}/sendDocument`, { method: "POST", body: docForm });
    const docJson = (await docResp.json()) as { ok: boolean; description?: string };
    return { ok: docJson.ok, description: docJson.description ?? json.description };
  }

  async downloadTextFile(fileId: string): Promise<string | null> {
    const info = await this.call<{ file_path?: string }>("getFile", { file_id: fileId });
    if (!info.ok || !info.result?.file_path) return null;
    const fileRes = await fetch(`${this.fileBaseUrl}/${info.result.file_path}`);
    if (!fileRes.ok) return null;
    return await fileRes.text();
  }

  async setMyCommands(commands: TelegramBotCommand[]): Promise<unknown> {
    const res = await this.call("setMyCommands", { commands });
    await this.call("setChatMenuButton", { menu_button: { type: "commands" } });
    return res;
  }

  async setWebhook(webhookUrl: string, secretToken?: string): Promise<unknown> {
    return this.call("setWebhook", {
      url: webhookUrl,
      allowed_updates: ["message", "callback_query"],
      ...(secretToken ? { secret_token: secretToken } : {}),
    });
  }

  private async call<T>(
    method: string,
    body: Record<string, unknown>,
  ): Promise<{ ok: boolean; result: T; description?: string; retry_after?: number }> {
    const resp = await fetch(`${this.baseUrl}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await resp.json()) as {
      ok: boolean;
      result: T;
      description?: string;
      parameters?: { retry_after?: number };
    };
    return {
      ok: json.ok,
      result: json.result,
      description: json.description,
      retry_after: json.parameters?.retry_after,
    };
  }
}
