FROM node:20-bookworm-slim

# Hardening guidance (enforce at container runtime, e.g. docker run / compose):
#   --read-only --tmpfs /tmp:rw,noexec,nosuid,size=64m --cap-drop=ALL --network=none --pids-limit=64
RUN apt-get update \
  && apt-get install -y --no-install-recommends gcc g++ binutils \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

RUN useradd --create-home --shell /bin/false appuser \
  && chown -R appuser:appuser /app

USER appuser

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["node", "src/index.js"]
