FROM node:26-slim AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')"
COPY vendor ./vendor
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY effect.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN pnpm exec tsc -p tsconfig.build.json && pnpm prune --prod --ignore-scripts

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4747 AGENT_BRAIN_HOME=/data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json LICENSE ./
COPY web ./web
COPY plugin ./plugin
RUN mkdir /data && chown node /data && ln -s /app/dist/cli.js /usr/local/bin/agent-brain && chmod +x dist/cli.js
USER node
VOLUME /data
EXPOSE 4747
HEALTHCHECK --interval=30s --start-period=30s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["agent-brain", "serve"]
