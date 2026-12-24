# Build estático do Next (out/) servido por nginx. NEXT_PUBLIC_BASE_PATH vem do workflow
# docker.yml; vazio (como na VPS, que usa um subdomínio por projeto), o site fica na raiz.
ARG NODE_VERSION=22
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_BASE_PATH=""
ENV NEXT_PUBLIC_BASE_PATH=$NEXT_PUBLIC_BASE_PATH
RUN npm run build
# .gz ao lado de cada arquivo de texto, servidos pelo gzip_static do nginx.
RUN find out -type f \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.txt' -o -name '*.json' -o -name '*.svg' \) -size +1k -exec gzip -9 -k {} +

FROM nginx:stable-alpine-slim
# Tira as páginas padrão da imagem (index.html e 50x.html): só o site fica servido.
RUN rm -rf /usr/share/nginx/html/*
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/out /usr/share/nginx/html
