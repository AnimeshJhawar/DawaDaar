# Build the app with Node, then serve the static build with nginx. No keys needed.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
# Railway and similar hosts pass the port in $PORT; locally it defaults to 80 (docker-compose maps 3000:80).
ENV PORT=80
# The optional AI relay: empty means off. docker-compose sets it to the brain service; 127.0.0.11 is Docker's DNS.
ENV BRAIN_URL="" NGINX_RESOLVER=127.0.0.11
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
