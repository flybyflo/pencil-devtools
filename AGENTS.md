## UI annotations from the iPad

The overlay is `overlay/overlay.ts`, injected by the iPad app in `ios/`. The relay (`relay/server.mts`) receives annotations from the app, stores them in `.annotations/`, and posts each one to a T3 Code thread, or leaves it for the `pencil` MCP server (`mcp/server.mts`) when no thread is given.
