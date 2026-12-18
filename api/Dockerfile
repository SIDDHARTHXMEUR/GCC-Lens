FROM node:20-bookworm-slim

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
