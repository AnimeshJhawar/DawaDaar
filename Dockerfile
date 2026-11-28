# Dawadar is a static web app: nginx serves the three files, no build step and no keys.
FROM nginx:1.27-alpine
COPY index.html app.js parser.js /usr/share/nginx/html/
EXPOSE 80
