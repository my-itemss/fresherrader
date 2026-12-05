FROM node:24-slim
WORKDIR /app
COPY . .
ENV HOST=0.0.0.0 PORT=3000 DB_FILE=/data/jobs.db
RUN mkdir -p /data
EXPOSE 3000
CMD ["node", "server.js"]
