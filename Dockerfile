# Development image: runs the API (tsx watch) and the Vite dev server together.
# For production, build the client with `npm run build` and run `npm start` behind a reverse proxy.
FROM node:26-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5000 5173

CMD ["npx", "concurrently", "npm run dev:server", "npm run dev:client -- --host 0.0.0.0"]
