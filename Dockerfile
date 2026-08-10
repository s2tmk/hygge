FROM node:24.14.1-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS verify
COPY . .
CMD ["npm", "run", "build"]

FROM verify AS local
EXPOSE 5173
CMD ["sh", "-c", "npm run db:migrate:local && npm run dev -- --host 0.0.0.0"]
