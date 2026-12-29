# Docker — running the app in a container

Curious Astronaut ships a `Dockerfile` at the repo root. It builds the whole
app (the frontend included) into one image that runs with nothing but Docker
on the host: no Python, Node, uv or mise. The same image runs on a laptop and
deploys to AWS (ECR + ECS). Written 2026-12-20, when the image first shipped.

> **The headline, if you read nothing else: the app has no login.** Anyone who
> can reach its port can use your API keys through Nova and run code in
> Skylab. Locally, publish the port on `127.0.0.1` only, as every command
> below does. On AWS, put sign-in in front of it (see
> [Deploying to AWS](#deploying-to-aws-ecr--ecs)).

## Run it locally

```bash
docker build -t curious-astronaut .
docker run -d --name curious-astronaut \
  -p 127.0.0.1:5000:5000 \
  -v curious-astronaut-home:/home/astronaut \
  curious-astronaut
```

Then open <http://127.0.0.1:5000>. The first launch shows the same setup as
any fresh install, asking for your keys (every one optional); they are saved
in the volume, so you enter them once.

There is no published image yet, so you build it from a clone. The first
build takes a few minutes; later ones reuse the cached layers.

### Where your things live

The app runs as the unprivileged user `astronaut` (uid 1000), and everything
it writes sits under that user's home folder, which the command above keeps in
the named volume `curious-astronaut-home`:

| Path in the container | Holds |
| --- | --- |
| `~/.local/share/curious-astronaut/config.json` | your settings and API keys |
| `~/.local/share/curious-astronaut/data/` | the cache, saved explorations and chats |

Those are the installed layout's ordinary paths (see `config.py`'s
`PROJECT_ROOT`), because the image installs the package exactly as
`pip install` would; nothing about the app is container-specific.

Skylab's notes and notebooks are **not** here: since v10.25.0 they live on
the Jupyter server Skylab works on (the kernel image below), never in the
app's container or on the machine it runs on.

Removing the container (`docker rm -f curious-astronaut`) keeps everything;
removing the volume (`docker volume rm curious-astronaut-home`) is the reset.

### What the container protects, and what it doesn't

The container keeps the app **away from your machine**. Skylab's notebooks,
and the code Nova runs in them in Autonomous mode, don't run in it at all:
since v10.25.0 they run only on a Jupyter server, which never sees the
app's `config.json` and keys. Run that server in the kernel image below.

## Skylab's server: the kernel image

Skylab works on a **Jupyter server** (since v10.25.0; it ran notebooks
there by choice from v10.18.0): its notes and notebooks live in the
server's folder, read and written over the server's contents API, and its
notebooks run on the server's kernels. With no server set, Skylab shows
where to set one. The same `Dockerfile` builds one, the **kernel image**: a
Jupyter server with the notebooks' usual packages (ipykernel, numpy,
matplotlib, pandas), started with `--ContentsManager.allow_hidden=True`,
which Skylab needs (each folder an exploration or paper owns holds a hidden
`.skylab.json`). It works whether the app runs in Docker or straight from
`pip install`.

```bash
docker build --target kernel -t curious-astronaut-kernel .
docker run -d --name skylab-kernel \
  -p 127.0.0.1:8888:8888 \
  -e JUPYTER_TOKEN="$(openssl rand -hex 24)" \
  -v skylab-files:/home/astronaut/skylab \
  curious-astronaut-kernel
docker exec skylab-kernel printenv JUPYTER_TOKEN   # the token, for Settings
```

Then in the app: **Settings → Skylab → Jupyter server**, address
`http://127.0.0.1:8888` and the token, then **Check**, which also says
whether the server keeps hidden files. Skylab's tree then shows the
server's folder, and notebooks opened from then on run there (one already
open keeps its kernel until it's closed).

Four things to know:

- **The named volume is where your notes are kept.** `skylab-files` holds
  the server's folder, so removing the container keeps them; without a
  volume they go with the container. To see them in JupyterLab too, open
  `http://127.0.0.1:8888/lab` with the same token. Nothing needs mounting
  from your machine; a bind mount (`-v ~/somewhere:/home/astronaut/skylab`)
  still works if you want the files on your own disk as well.
- **Any Jupyter server will do**, not only this image, as long as it allows
  hidden files: `jupyter server --ContentsManager.allow_hidden=True`, with a
  token. Its root folder is Skylab's top.
- **The token is the key to that server.** Anyone who has it and can reach
  the port can read your notes and run code there, so publish the port on
  `127.0.0.1` only, as above, and keep the token like an API key (Skylab
  masks it in Settings, stores it in `config.json`, and sends it only in the
  `Authorization` header).
- **What the code can reach:** the server's own files, Skylab's folder, and
  the network. Not your API keys, the app's `data/`, or the rest of your
  disk.

**With the app in Docker too**, put them on one network, so the app reaches
the server by name:

```bash
docker network create skylab
docker run -d --name skylab-kernel --network skylab \
  -e JUPYTER_TOKEN=… -v skylab-files:/home/astronaut/skylab curious-astronaut-kernel
docker run -d --name curious-astronaut --network skylab \
  -p 127.0.0.1:5000:5000 -v curious-astronaut-home:/home/astronaut curious-astronaut
```

and give Settings `http://skylab-kernel:8888`. Check warns that this is plain
http off the app's machine; on a private Docker network that only the two
containers share, that's fine.

**Running it elsewhere**, a GPU machine or your own AWS, is the same image
and the same two settings, and Skylab's files go there with it. Reach it
over `https` or a tunnel (SSH, SSM) to `127.0.0.1`, never plain http across
a network: the token, your notes and your code would travel readable. The
AWS recipe is Skylab's stage 8 in `OnePager.md`.

**Hosting the app itself under a domain name** needs that name in
`config.json`'s `server.allowed_hosts` (v10.32.2); it answers to `localhost`
and IP addresses without it. The app has no login, so put one in front of it:
anyone who can open it can read its settings.

### What's in the image

Built with the `pdf`, `corpus` and `lab` extras (PDF figures, the offline S2
corpus, Skylab's link to its Jupyter server); about 850 MB uncompressed. Not `sources` (search
over your uploaded books and PDFs): torch, with its CUDA packages on Linux,
would add about a gigabyte. Add it at build time if you want it:

```bash
docker build --build-arg EXTRAS="pdf corpus lab sources" -t curious-astronaut .
```

The server is the same threaded Flask server `astronaut serve` runs: fine for
one person, not built for many concurrent users.

## Deploying to AWS (ECR + ECS)

The image deploys as it is. What AWS adds is somewhere to keep the volume, and
a door that checks who comes in.

1. **Build for the right CPU.** A Mac builds `arm64` images. Either run the
   ECS task on ARM64 (Graviton, which Fargate supports) or build for
   `linux/amd64`:
   `docker build --platform linux/amd64 -t curious-astronaut .`
2. **Push to ECR**: create a repository, `aws ecr get-login-password | docker
   login …`, then tag and push.
3. **Give it storage that survives a restart.** A Fargate task's disk is gone
   when the task stops. Mount an **EFS** file system at `/home/astronaut`,
   through an EFS access point owned by uid/gid 1000 so the `astronaut` user
   can write to it. Without EFS every restart is a first launch: no settings,
   no saved explorations.
4. **Put sign-in in front of it.** Never give the task a public IP or a public
   load balancer without authentication. Either:
   - **private only**: no public endpoint, reached over a VPN or an SSM port
     forward; or
   - **an Application Load Balancer with built-in sign-in**: an HTTPS listener
     whose rule authenticates through Amazon Cognito or any OIDC provider
     (Okta, IAM Identity Center…) before forwarding, and a security group on
     the task that accepts traffic **only from the load balancer's** security
     group, so nobody can go around it.
5. **Keys.** Enter them in the app's first-launch setup once it's up; they are
   saved to `config.json` on EFS. The app doesn't read keys from environment
   variables, so ECS task secrets (Secrets Manager) can't supply them yet.
6. **Health check.** Target `/api/health` (the image's own `HEALTHCHECK` uses
   it too) on port 5000.

## How it's built

The `Dockerfile` has three stages, so the final image carries neither Node,
nor uv, nor the source tree:

1. **frontend**: `npm ci` and `npm run build` on a Node image.
2. **build**: uv installs the dependencies from `uv.lock` (`--locked`, so the
   image resolves exactly what CI tested), then the package itself **not
   editable**, so `hatch_build.py` bundles the built frontend into it exactly
   as it does for the PyPI wheel. The stage fails if the bundle didn't land.
   The order matters for the same reason as in `release.yml`: built without
   `frontend/dist`, the package is valid and serves "Frontend not built yet".
3. **runtime**: the venv on `python:3.14-slim`, as user `astronaut`, listening
   on `0.0.0.0:5000`. That's on all interfaces *inside* the container, which
   is what lets Docker forward to it at all; the `-p 127.0.0.1:…` above is
   what keeps it off your network.

`.dockerignore` keeps `config.json`, `.env`, `.config-location` and `data/` out
of the build context, so local keys and chats can never land in an image
layer; the image starts from `config.example.json` like any fresh install.

The **kernel** target is separate: `python:3.14-slim`, the server and the
notebooks' packages from PyPI, the same unprivileged uid 1000, the
server's root at `/home/astronaut/skylab`, and hidden files allowed. It sits before the runtime stage
in the file, so a plain `docker build` still builds the app.

**How it's verified.** `test/test_packaging.py` checks the `.dockerignore`
exclusions, that the Dockerfile's uv is the one `.tool-versions` pins, that
the kernel image installs the server, ipykernel and the science stack and
allows hidden files, and
that the app is still the default target. CI's `docker` job
(`.github/workflows/ci.yml`) builds the image, starts it and waits for
`/api/health`, then builds the kernel image, starts it with a token and asks
it for its kernels, since nothing else ever builds either.
