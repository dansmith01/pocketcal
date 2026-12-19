FROM node:22-bookworm-slim

# Latin Modern = the Computer Modern fonts LaTeX used; the others are for text overlays.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      fonts-lmodern fonts-urw-base35 fonts-dejavu-core fonts-lobster fonts-comfortaa \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

# App source lives in /app/src so it can be bind-mounted for development
# while node_modules stays in /app/node_modules.
COPY shared ./src/shared
COPY server ./src/server
COPY public ./src/public
COPY package.json ./src/

ENV NODE_ENV=production DATA_DIR=/data PORT=8080
VOLUME /data
EXPOSE 8080
CMD ["node", "src/server/index.js"]
