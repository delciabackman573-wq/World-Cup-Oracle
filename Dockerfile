FROM node:24-slim

WORKDIR /app

COPY package.json ./
COPY server.js ./
COPY lib ./lib
COPY public ./public
COPY scripts ./scripts
COPY README.md ./

RUN mkdir -p data

ENV PORT=3000
EXPOSE 3000

CMD ["sh", "-c", "node scripts/importOpenFootball2026.js && node server.js"]
