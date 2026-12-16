#!/usr/bin/env bash
# Deploys the LexRAG backend to Azure Container Apps (works on an Azure for
# Students subscription). Run it in Azure Cloud Shell (Bash):
#
#   git clone -b eval-and-deploy https://github.com/Jesse-97/LexRAG && cd LexRAG
#   REGION=<allowed region> bash deploy/azure-containerapp.sh
#
# Optional overrides: RG, ENV_NAME, APP, IMAGE, CPU, MEMORY, CORS_ORIGINS,
# GHCR_USER + GHCR_TOKEN (only if the GHCR package is still private).
set -euo pipefail

REGION="${REGION:?Set REGION to a region your subscription allows, e.g. REGION=centralindia}"
RG="${RG:-lexrag-rg}"
ENV_NAME="${ENV_NAME:-lexrag-env}"
APP="${APP:-lexrag-api}"
IMAGE="${IMAGE:-ghcr.io/jesse-97/lexrag-backend:onnx}"
CPU="${CPU:-1.0}"
MEMORY="${MEMORY:-2.0Gi}"
CORS_ORIGINS="${CORS_ORIGINS:-https://lexrag.greeman.in}"

read -rsp "MongoDB Atlas connection string: " MONGO_URI; echo
read -rsp "Groq API key (leave empty for retrieval-only): " LLM_API_KEY; echo
LLM_PROVIDER=openai
if [ -z "$LLM_API_KEY" ]; then LLM_PROVIDER=none; LLM_API_KEY=unused; fi

REGISTRY_ARGS=()
if [ -n "${GHCR_TOKEN:-}" ]; then
  REGISTRY_ARGS=(--registry-server ghcr.io --registry-username "${GHCR_USER:-Jesse-97}" --registry-password "$GHCR_TOKEN")
fi

az extension add --name containerapp --upgrade -y --only-show-errors
az provider register --namespace Microsoft.App --wait
az provider register --namespace Microsoft.OperationalInsights --wait

az group create -n "$RG" -l "$REGION" -o none
# No Log Analytics workspace: it is billed separately. Use `az containerapp logs show` instead.
az containerapp env create -n "$ENV_NAME" -g "$RG" -l "$REGION" --logs-destination none -o none

az containerapp create -n "$APP" -g "$RG" --environment "$ENV_NAME" \
  --image "$IMAGE" "${REGISTRY_ARGS[@]}" \
  --target-port 8080 --ingress external \
  --cpu "$CPU" --memory "$MEMORY" \
  --min-replicas 0 --max-replicas 1 \
  --secrets "mongo-uri=$MONGO_URI" "llm-api-key=$LLM_API_KEY" \
  --env-vars \
    MONGO_URI=secretref:mongo-uri \
    LLM_API_KEY=secretref:llm-api-key \
    LLM_PROVIDER="$LLM_PROVIDER" \
    LLM_BASE_URL=https://api.groq.com/openai/v1 \
    LLM_MODEL=llama-3.1-8b-instant \
    ALLOW_UPLOADS=false \
    CORS_ORIGINS="$CORS_ORIGINS" \
  -o none

FQDN=$(az containerapp show -n "$APP" -g "$RG" --query properties.configuration.ingress.fqdn -o tsv)
echo
echo "Backend URL: https://$FQDN"
echo "Health check: https://$FQDN/api/health (first request after idle takes a while: the app scales from zero)"
