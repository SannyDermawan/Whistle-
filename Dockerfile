# Whistle: web + agent in one container. State in /data (mount a volume).
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production WHISTLE_DB=/data/whistle.db PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://localhost:3000/api/health').then(r=>r.json()).then(j=>process.exit(j.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "start"]
