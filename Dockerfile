FROM node:24-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY backend/src ./src
COPY backend/certs ./certs
COPY --from=frontend /app/frontend/dist /app/frontend/dist
ENV NODE_ENV=production SERVE_FRONTEND=true
USER node
EXPOSE 3000
CMD ["npm", "run", "start:hosted"]
