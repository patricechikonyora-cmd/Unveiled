# Unveiled API and web apps (staging and, later, production). Node runs the TypeScript sources directly
# (type stripping, Node >= 22.18), so there is no build step. The only runtime dependency is `pg`.
FROM node:22-bookworm-slim
# psql is used by the migration and staff scripts. The running app uses the pooled `pg` driver.
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/unveiled
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/web/public ./apps/web/public
COPY apps/admin/public ./apps/admin/public
COPY db ./db
COPY scripts/migrate.ts scripts/create-staff.ts scripts/wipe-tester-data.ts ./scripts/
ENV NODE_ENV=production PORT=8080
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/api/src/prod.ts"]
