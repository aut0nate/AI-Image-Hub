<a name="top"></a>

# AI Image Hub

![Next.js](https://img.shields.io/badge/Next.js-215D82?style=flat)
![TypeScript](https://img.shields.io/badge/TypeScript-306C58?style=flat)
![Docker](https://img.shields.io/badge/Docker-64519B?style=flat)

<a name="introduction"></a>

AI Image Hub is a personal web app for publishing AI-generated images and the prompts behind them.

It is for people who want a simple gallery where visitors can browse finished images, view prompt details, and filter the collection by category. The public site is browse-only, while a single owner can sign in to upload, edit, and delete images.

**Start Here** · [Features](#features) · [Studio](#studio) · [Test Locally](#test-locally)

## Contents

- **Explore** — [Features](#features) · [Studio](#studio) · [Stack](#stack)
- **Set Up** — [Requirements](#requirements) · [Configuration (.env)](#configuration-env) · [Authentik Setup](#authentik-setup) · [Test Locally](#test-locally) · [Test Locally Using Docker](#test-locally-using-docker)
- **Operate** — [Server Deployment](#server-deployment) · [GitHub Actions](#github-actions) · [Security Notes](#security-notes)
- **Project** — [AI-Assisted Development](#ai-assisted-development) · [Contributions](#contributions) · [License](#license)

## Features

![AI Image Hub gallery](./images/AI-Art-Hub.jpeg)

- Publish AI-generated images with their prompts, model details, categories, and dates.
- Browse a dark, image-focused public gallery.
- Filter the gallery by category and model.
- Open image details in a modal with prompt copy controls.
- Manage uploads, edits, and deletes from a protected owner area.

[↑ Back to Top](#top) · [Contents](#contents)

## Studio

Sign in at `/admin`. Upload an image, paste the original prompt and check the suggestions. **Match locally** adds categories and tags from keyword rules in `lib/matching.ts`.

It can also read separate lines such as `Model: GPT Image 2` and `Provider: OpenAI`. Known models can identify their provider. Unknown details stay editable. Use Enter or commas to add labels.

Publication requires a prompt, provider, model and category. Published tags are searchable.

### Provider and model

When you save a draft or publish an upload, Studio remembers the provider and model in the owner’s library across devices. Changing either field on an existing image also updates the list. Cancelling, failed uploads and unrelated edits leave the default alone. The initial list comes from existing images, newest first.

For new uploads, file details take priority over labelled prompt lines. If both are missing, Studio uses your upload defaults. When only a provider is known, Studio offers its last used model.

Check the suggestions before saving. Choose a different option in either dropdown or use **+ Add** to type a new name. **Done** returns to the list. Saving the image keeps the options even if you later delete the image.

Open **Settings** in the Studio header to manage providers and their models without editing images. Expand a provider to add, rename or remove models. Confirm each name with the tick, then select **Save changes**. Changes apply across devices and leave existing images untouched.

**Use last saved** follows the most recently saved complete pair. **Use fixed defaults** keeps your chosen pair even after you save an image with different details. File details, labelled prompt hints and manual choices still take priority. Switch defaults before removing a fixed option.

### Optional image tagging

Set `OPENAI_API_KEY` on the server or in the ignored `.env.local` file and restart Studio. Keep this key separate from public browser variables. With a key configured, **Auto-tag with OpenAI** starts enabled.

Switch it off before choosing an image to keep that upload local. The setting applies to subsequent uploads until you reload Studio. Turning it back on also analyses the currently selected file.

Choosing a file with this option enabled uses paid API credit even if you cancel the upload. Only use this option in a trusted owner session.

Studio sends a metadata-free JPEG preview up to 512 pixels on its longest side to the OpenAI Responses API with storage disabled. It sends neither the filename nor your prompt. The model suggests editable categories and tags. Local prompt rules remain available if the API fails. No background scans run on the existing library.

Provider and model suggestions come from local file details and explicitly labelled prompt lines. A ChatGPT image filename can suggest OpenAI. Check these suggestions before publishing, especially if the original file has been converted or renamed. Unknown fields remain editable.

Uploads are limited to 15 MB. Studio optimises images for the gallery and checks new uploads for exact duplicates. Keep a separate copy of each original file. Editing a prompt preserves the original in Studio.

### Isolated local preview

Use a disposable checkout with a consistent SQLite backup at `data/gallery.sqlite` and matching copied uploads in `uploads/`. Do not point it at live storage. The preview runs on loopback ports 3473 and 3474. Anyone with local access can sign in using the simulated owner. Use only on a trusted machine.

```sh
touch data/.studio-preview
npm run build
cp -R public .next/standalone/
cp -R .next/static .next/standalone/.next/
npm run studio:preview
```

Open [Studio](http://127.0.0.1:3473/admin) and sign in again after each restart. Run `npm run test:studio` for temporary database tests and simulated OpenAI suggestions and `npm run uploads:check` to check the copied files.

Back up SQLite and uploads together before upgrading. Existing rows remain published with their original category. Older versions do not hide drafts. Restore the matching pre-upgrade backup before rolling back to an older version.

[↑ Back to Top](#top) · [Contents](#contents)

## Stack

- Next.js App Router
- React
- TypeScript
- SQLite
- Authentik OpenID Connect for owner sign-in
- Docker and Docker Compose
- GitHub Container Registry
- GitHub Actions

[↑ Back to Top](#top) · [Contents](#contents)

## Requirements

Before running this project, install:

- Node.js 22
- npm
- Docker and Docker Compose, for container testing or server deployment
- OpenSSL, for generating a local session secret
- An Authentik OAuth2/OpenID Provider for sign-in

[↑ Back to Top](#top) · [Contents](#contents)

## Configuration (.env)

1. Create a local `.env` file from the example file:

    ```bash
    cp .env.example .env
    ```

2. Update `.env` with values for your local setup:

    ```bash
    APP_URL=http://127.0.0.1:3000
    AUTHENTIK_ISSUER=https://auth.example.com/application/o/ai-image-hub
    AUTHENTIK_CLIENT_ID=replace-with-authentik-client-id
    AUTHENTIK_CLIENT_SECRET=replace-with-authentik-client-secret
    AUTHENTIK_ADMIN_EMAIL=owner@example.com
    SESSION_SECRET=replace-with-a-long-random-secret
    DATABASE_URL=file:./data/gallery.sqlite
    UPLOAD_DIR=./uploads
    ```

3. Generate a session secret:

    ```bash
    openssl rand -base64 48
    ```

Environment notes:

- `APP_URL` is the public base URL for the app. For local npm development, use the same host you open in the browser, for example `http://127.0.0.1:3000`. In production this should be the public HTTPS origin so post-login redirects do not use the internal container URL.
- `AUTHENTIK_ISSUER` is the Authentik application issuer, usually `https://auth.example.com/application/o/<slug>`.
- `AUTHENTIK_CLIENT_ID` and `AUTHENTIK_CLIENT_SECRET` come from the Authentik OAuth2/OpenID Provider.
- `AUTHENTIK_ADMIN_EMAIL` must match the email claim for the owner account allowed into the admin area.
- `AUTHENTIK_REDIRECT_URI` is optional. Set it only when the callback is not `APP_URL + /auth/callback`. The app also supports `APP_URL + /admin/auth/callback` for deployments already configured that way in Authentik. When `APP_URL` is not set, the app uses this redirect URI to infer the public origin for callback success and error redirects.
- `SESSION_SECRET` signs admin session cookies. Keep it long, random, and stable for a deployment.
- `DATABASE_URL` controls the SQLite database path. Local npm development uses `file:./data/gallery.sqlite`.
- `UPLOAD_DIR` controls where uploaded images are stored. Local npm development uses `./uploads`.

[↑ Back to Top](#top) · [Contents](#contents)

## Authentik Setup

Create an OAuth2/OpenID Provider in Authentik:

- Provider type: OAuth2/OpenID Provider.
- Client type: Confidential.
- Redirect URI: `<APP_URL>/auth/callback`, for example `https://gallery.example.com/auth/callback`. Existing Authentik providers may also use `<APP_URL>/admin/auth/callback`.
- Signing key: an RSA key so ID tokens are signed with RS256.
- Scopes: `openid`, `profile`, and `email`.

Create an Authentik Application using that provider. The application slug should match the slug in `AUTHENTIK_ISSUER`, for example `ai-image-hub` in `https://auth.example.com/application/o/ai-image-hub`.

The admin area is single-owner only. The Authentik user's email address must match `AUTHENTIK_ADMIN_EMAIL`.

[↑ Back to Top](#top) · [Contents](#contents)

## Test Locally

1. Install dependencies:

    ```bash
    npm install
    ```

2. Create and update `.env` using the configuration steps above.

3. Start the app:

    ```bash
    npm run dev
    ```

4. Open `http://127.0.0.1:3000`.

5. Before handing off changes, run:

    ```bash
    npm run typecheck
    npm run lint
    npm run build
    ```

[↑ Back to Top](#top) · [Contents](#contents)

## Test Locally Using Docker

Docker is useful for checking the container before server deployment. The local Compose file builds the image from this repository, reads `.env`, publishes the app on `127.0.0.1:3001`, and stores SQLite data, uploads, and the Next.js cache in local project folders.

1. Start the local Docker stack:

    ```bash
    docker compose up --build
    ```

    The app will be available at `http://127.0.0.1:3001`.

2. Stop the stack:

    ```bash
    docker compose down
    ```

>[!Note]
The local Compose file is `docker-compose.yaml`. The production source Compose file is `docker-compose.prod.yaml`.

[↑ Back to Top](#top) · [Contents](#contents)

## Server Deployment

You can run this on your own server by pulling the latest Docker image from `ghcr.io/aut0nate/ai-gallery:${IMAGE_TAG:-latest}`.

Use the structure that fits your own environment and preferred deployment methods. For public-facing access, put the service behind HTTPS using a reverse proxy such as Nginx Proxy Manager, Caddy, Traefik, or another preferred option. In my environment, I am using Nginx Proxy Manager with a docker network named `edge-net`.

For most Docker-based deployments:

1. Create a directory in your chosen location on your server, for example `/opt/stacks/ai-gallery`.
2. Change into this directory.
3. Ensure the production Compose file is saved in this directory. In this repository the production source file is `docker-compose.prod.yaml`, but the associated GitHub Actions CI/CD workflow should save it as `docker-compose.yaml`.
4. Create a `.env` file:

    ```bash
    APP_URL=https://gallery.example.com
    AUTHENTIK_ISSUER=https://auth.example.com/application/o/ai-image-hub
    AUTHENTIK_CLIENT_ID=replace-with-authentik-client-id
    AUTHENTIK_CLIENT_SECRET=replace-with-authentik-client-secret
    AUTHENTIK_ADMIN_EMAIL=owner@example.com
    SESSION_SECRET=replace-with-a-long-random-secret
    DATABASE_URL=file:./data/gallery.sqlite
    UPLOAD_DIR=./uploads
    IMAGE_TAG=latest
    ```

5. Create the external Docker network or create your own and update the production Compose file accordingly.

    ```bash
    docker network create edge-net
    ```

6. Start the public image using the Compose file name on your server:

    ```bash
    docker compose -f docker-compose.yaml up -d
    ```

7. Configure your reverse proxy to the app container on port `3000`.
8. Verify the public URL after deployment.

Example production files:

- `docker-compose.prod.yaml`
- `docker-compose.yaml`
- `.env`

After deployment, verify:

- The public homepage loads.
- `/login` loads.
- The login button redirects to Authentik.
- Authentik sign-in returns to `/admin`.
- Image details and prompt copy controls work.
- Image search and filters work.
- Uploads remain available after restarting the container.

Back up the SQLite database and uploaded images regularly from the `ai-gallery-data` and `ai-gallery-uploads` volumes, or from your chosen mounted storage location.

[↑ Back to Top](#top) · [Contents](#contents)

## GitHub Actions

- `CI - Validate and build` should run on pull requests and pushes to `main`.
- CI should install dependencies, run linting, run type checks, build the Next.js application, build a Docker image, and smoke test the container locally.
- Pull requests and pushes to `main` run checks only. A merge does not publish an image or deploy.
- After explicit approval for both publication and deployment, open **Actions → CD - Build and deploy → Run workflow**, select `main` and tick the confirmation. This runs both operations in sequence.
- The workflow checks the current commit and successful push CI before publication and again before deployment. If deployment is blocked after publication, the image may already exist. Review the run and the current server version before retrying.
- CD should build and push `ghcr.io/aut0nate/ai-gallery:latest` and `ghcr.io/aut0nate/ai-gallery:<commit-sha>`.
- CD should upload `docker-compose.prod.yaml` to the server as `docker-compose.yaml`, update `IMAGE_TAG` in the server `.env`, then run `docker compose pull` and `docker compose up -d`.
- Deployment SSH details should be stored in GitHub Actions secrets: `VPS_HOST`, `VPS_PORT`, `VPS_USER`, and `VPS_SSH_KEY`.
- Production runtime values should live in the server `.env`, not in workflow files.

[↑ Back to Top](#top) · [Contents](#contents)

## Security Notes

- Do not commit `.env`.
- Keep `SESSION_SECRET` long and random.
- Store Authentik client secrets in `.env` or deployment secret storage only.
- The admin login uses Authentik OIDC with PKCE, verified ID tokens, owner email allow-listing, and signed HTTP-only app session cookies.
- Store production secrets in the deployment environment or GitHub Actions secrets, not in the repository.
- Rotate `SESSION_SECRET` if it is ever exposed. Rotating the secret signs every existing admin session out.
- Public visitors should only see images and prompts that are intended to be public.

[↑ Back to Top](#top) · [Contents](#contents)

## AI-Assisted Development

AI Image Hub was built with **OpenAI Codex using GPT-5.5**. This repository includes an [`AGENTS.md`](./AGENTS.md) file, which provides structured instructions and context for AI coding agents. It defines expectations, constraints, and project-specific guidance to help keep contributions consistent and reliable.

[↑ Back to Top](#top) · [Contents](#contents)

## Contributions

Contributions, ideas, and suggestions are welcome.

If you have improvements, feature ideas, or bug fixes, feel free to open an issue or submit a pull request. All contributions are appreciated and help improve the project.

[↑ Back to Top](#top) · [Contents](#contents)

## License

This project is licensed under the MIT License. See [LICENSE](./LICENSE) for details.

[↑ Back to Top](#top) · [Contents](#contents)
