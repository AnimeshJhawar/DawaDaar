# DawaDaar's AI relay. Its one dependency (pg, for the usage log) is installed from the lock file.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY prompt.mjs server.mjs turns.mjs backups.mjs ./
ENV PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]
