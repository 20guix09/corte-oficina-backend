FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
USER node
ENV NODE_ENV=production
ENV PORT=3000
ENV PGSSLROOTCERT=/app/src/certs/supabase-root-2021.crt
EXPOSE 3000
CMD ["node", "src/server.js"]
