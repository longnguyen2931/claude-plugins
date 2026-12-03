export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

declare module 'claude-code' {
  interface PluginState {
    'calm-theme': {
      branch: Shaped<string>
      cwd: Shaped<string>
      model: Shaped<string>
      limits: Shaped<Limit[]>
    }
  }
}
