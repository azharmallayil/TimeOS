# TimeOS Local Development Docker Stack

Provides local container services for testing the AWS EC2 side (`redis`, local `postgres` fallback, and Nginx ADMS reverse proxy) without exposing Redis publicly.

## Services

- **`redis`** (`127.0.0.1:6379`): Private Redis for `@timeos/worker` and `@timeos/adms-gateway` BullMQ queues.
- **`postgres`** (`127.0.0.1:54322`): Local PostgreSQL 17 container when testing offline outside hosted Supabase.
- **`adms-nginx`** (`127.0.0.1:8443`): Nginx reverse proxy forwarding to local `apps/adms-gateway` (`:4100`).

## Usage

```bash
docker compose -f docker/docker-compose.yml up -d
```
