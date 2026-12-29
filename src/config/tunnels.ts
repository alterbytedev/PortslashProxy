/** Ways to be reachable without a public IP address or a domain. portslash shows the command, and installs nothing. */
export interface Tunnel {
  name: string;
  /** What someone needs before the command works. */
  needs: string;
  /** `port` is where Nginx waits for the tunnel. Left out: there is no single command. */
  command?: (port: number) => string;
  steps: (port: number) => string;
  guide: string;
}

export const TUNNELS: readonly Tunnel[] = [
  {
    name: "Tailscale Funnel",
    needs: "A Tailscale account",
    command: (port) => `sudo tailscale funnel --bg ${port}`,
    steps: () => "Run this on the server. It prints an address that ends in .ts.net.",
    guide: "https://tailscale.com/docs/features/tailscale-funnel",
  },
  {
    name: "Cloudflare Tunnel",
    needs: "A Cloudflare account, and a domain there",
    steps: (port) => `Make a tunnel in the Cloudflare dashboard, and point a hostname to http://localhost:${port}`,
    guide: "https://developers.cloudflare.com/tunnel/",
  },
  {
    name: "Cloudflare Quick Tunnel",
    needs: "Only the cloudflared program",
    command: (port) => `cloudflared tunnel --url http://localhost:${port}`,
    steps: () => "Only for trying: the address is random, and another one after every start.",
    guide: "https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/",
  },
  {
    name: "ngrok",
    needs: "An ngrok account",
    command: (port) => `ngrok http ${port}`,
    steps: () => "Run this on the server. It prints the address after Forwarding.",
    guide: "https://ngrok.com/docs",
  },
  {
    name: "Another one",
    needs: "A tunnel of your choice, such as frp, Pangolin or zrok",
    steps: (port) => `Let it forward to localhost:${port} on this server, with https on the outside.`,
    guide: "https://github.com/anderspitman/awesome-tunneling",
  },
];
