export type Role = "user" | "assistant" | "system";

export interface Attachment {
  id: string;
  name: string;
  /** MIME type as reported by the browser */
  mime: string;
  size: number;
  /** Extracted text content (for text-like files and PDFs) */
  text?: string;
  /** Data URL preview (images only) */
  dataUrl?: string;
  kind: "text" | "image" | "pdf" | "other";
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  /** Model "thinking" / reasoning trace, shown collapsed */
  reasoning?: string;
  attachments?: Attachment[];
  /** Web-search results used to ground this message (assistant turns) */
  sources?: SearchResult[];
  createdAt: number;
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  updatedAt: number;
}

/** Payload sent to /api/chat */
export interface ChatRequestMessage {
  role: Role;
  content: string;
}

export interface ChatRequest {
  messages: ChatRequestMessage[];
  enableThinking: boolean;
}
