#!/usr/bin/env bash
# ==============================================================================
# 🏎️ SILENT CO-DRIVER — PERMANENT CLOUDFLARE TUNNEL SETUP SCRIPT
# Creates a permanent, fixed URL that NEVER changes across restarts or updates
# ==============================================================================

set -e

GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo -e "${CYAN}"
echo "======================================================================"
echo "🏎️  SILENT CO-DRIVER — PERMANENT CLOUDFLARE TUNNEL INSTALLER"
echo "======================================================================"
echo -e "${NC}"

TOKEN="$1"

# 1. Check if cloudflared is installed
if ! command -v cloudflared &> /dev/null; then
    echo -e "${CYAN}>> Installing Cloudflare CLI (cloudflared)...${NC}"
    curl -L --output /tmp/cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
    dpkg -i /tmp/cloudflared.deb || apt-get install -f -y
    rm -f /tmp/cloudflared.deb
fi

# 2. Check if Token was provided
if [ -z "$TOKEN" ]; then
    echo -e "${YELLOW}======================================================================${NC}"
    echo -e "${YELLOW}📌 HOW TO GET YOUR FREE PERMANENT CLOUDFLARE TOKEN (2 Minutes):${NC}"
    echo -e "${YELLOW}======================================================================${NC}"
    echo -e "1. Go to: ${CYAN}https://one.dash.cloudflare.com/${NC}"
    echo -e "2. Navigate to: ${CYAN}Networks ➔ Tunnels ➔ Create a Tunnel${NC}"
    echo -e "3. Select '${CYAN}Cloudflared${NC}' and name it: ${CYAN}f1-silent-codriver${NC}"
    echo -e "4. Copy the long token string after '${CYAN}tunnel run --token ...${NC}'"
    echo -e "5. In the next step on Cloudflare, set Public Hostname:"
    echo -e "   - Subdomain: ${CYAN}f1${NC} (or whatever you want)"
    echo -e "   - Service Type: ${CYAN}HTTP${NC}"
    echo -e "   - URL: ${CYAN}localhost:8000${NC}"
    echo -e "6. Run this script with your token:"
    echo -e "   ${GREEN}./setup_permanent_tunnel.sh YOUR_TUNNEL_TOKEN${NC}"
    echo -e "${YELLOW}======================================================================${NC}"
    exit 1
fi

echo -e "${CYAN}>> Installing permanent Cloudflare system service...${NC}"
cloudflared service uninstall 2>/dev/null || true
cloudflared service install "$TOKEN"

# Start the permanent service
systemctl daemon-reload
systemctl enable cloudflared
systemctl restart cloudflared

echo ""
echo -e "${GREEN}======================================================================${NC}"
echo -e "${GREEN}🎉 PERMANENT CLOUDFLARE TUNNEL INSTALLED AS A SYSTEM SERVICE!${NC}"
echo -e "${GREEN}======================================================================${NC}"
echo -e "✓ The tunnel is now permanently bound to your fixed Cloudflare domain."
echo -e "✓ It will automatically start on VM reboots and survive all future code updates."
echo -e "✓ Check service status anytime with: ${CYAN}systemctl status cloudflared${NC}"
echo -e "${GREEN}======================================================================${NC}"
