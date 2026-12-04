# Production image for the Trionix Tickets API + static frontend.
# Configuration comes from environment variables (MONGODB_URI, PORT); no .env file is baked in.
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=3000

WORKDIR /app

# Dependencies first, so this layer is cached while only the source changes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Only the files the app needs at runtime (seed.js too, for `docker compose run --rm app node seed.js`)
COPY app.js db.js seed.js ./
COPY models ./models
COPY routes ./routes
COPY middleware ./middleware
COPY public ./public

# The official image ships an unprivileged "node" user
USER node

EXPOSE 3000

# Healthy once the server answers and MongoDB is connected
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => r.json()).then(d => process.exit(d.database === 'connected' ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "app.js"]
