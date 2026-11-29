# DawaDaar's AI relay. No npm install: it uses only Node's own modules.
FROM node:22-alpine
WORKDIR /app
COPY prompt.mjs server.mjs ./
ENV PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server.mjs"]
