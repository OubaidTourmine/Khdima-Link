FROM node:22-bookworm AS build
WORKDIR /app

COPY front-end/package.json front-end/package-lock.json ./
RUN npm ci --include=dev
COPY front-end/index.html front-end/tsconfig*.json front-end/vite.config.ts ./
COPY front-end/src ./src
COPY front-end/public ./public
RUN VITE_API_BASE_URL=/micro-services/identity npm run build

FROM nginx:bookworm
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
