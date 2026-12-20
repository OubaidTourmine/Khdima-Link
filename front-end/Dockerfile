FROM node:22-bookworm AS build
WORKDIR /app

COPY front-end/package.json front-end/package-lock.json ./
RUN npm ci --include=dev
COPY front-end/index.html front-end/tsconfig*.json front-end/vite.config.ts ./
COPY front-end/src ./src
COPY front-end/public ./public
ARG VITE_API_BASE_URL=/micro-services/identity
ARG VITE_HIRING_BASE_URL=/micro-services/hiring
ARG VITE_CHAT_BASE_URL=/micro-services/communication
ARG VITE_GOOGLE_CLIENT_ID=
ARG VITE_JOBS_API_BASE_URL=
RUN npm run build

FROM nginx:bookworm
COPY --chmod=755 docker/20-local-tls.sh /docker-entrypoint.d/20-local-tls.sh
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
