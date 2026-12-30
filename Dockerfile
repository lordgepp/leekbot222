FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8787
COPY package.json ./
COPY engine/ ./engine/
COPY worker/ ./worker/
USER node
EXPOSE 8787
CMD ["node","engine/start.mjs"]
