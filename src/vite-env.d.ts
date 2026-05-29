/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEEPSEEK_API_KEY?: string;
  readonly VITE_SILICONFLOW_API_KEY?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_MODEL?: string;
  readonly VITE_CONTEXT_MEMORY_CHARS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
