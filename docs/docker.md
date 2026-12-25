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
| `~/.local/share/curious-astronaut/data/` | the cache, saved explorations and chats, and Skylab's notebook Python |
| `~/skylab/` | Skylab's notes and notebooks |

Those are the installed layout's ordinary paths (see `config.py`'s
`PROJECT_ROOT`), because the image installs the package exactly as
`pip install` would; nothing about the app is container-specific.

**Skylab's files belong on your own disk**, where Finder and other editors can
open them. Bind-mount the folder over the volume's copy:

```bash
docker run -d --name curious-astronaut \
  -p 127.0.0.1:5000:5000 \
  -v curious-astronaut-home:/home/astronaut \
  -v ~/skylab:/home/astronaut/skylab \
  curious-astronaut
```

Removing the container (`docker rm -f curious-astronaut`) keeps everything;
removing the volume (`docker volume rm curious-astronaut-home`) is the reset.

### What the container protects, and what it doesn't

The container keeps the app and Skylab's notebooks **away from your machine**:
code Nova runs in Autonomous mode can reach the container's files and the
folders you mount, not the rest of your disk. On its own it does **not** keep
that code away from your **keys**: notebooks run as the same user, in the
same container, as the app and its `config.json`. To keep the keys out of
reach too, run notebooks in the **kernel image** below, a container of their
own that never sees `config.json` (since v10.18.0).

## Skylab's notebooks in a container of their own

The same `Dockerfile` builds a second image, the **kernel image**: a Jupyter
server with the notebooks' usual packages (ipykernel, numpy, matplotlib,
pandas). Skylab connects to it by address and token, so notebooks, and the
code Nova runs in them, execute there instead of next to the app and its
keys. It works whether the app runs in Docker or straight from `pip install`.

```bash
docker build --target kernel -t curious-astronaut-kernel .
docker run -d --name skylab-kernel \
  -p 127.0.0.1:8888:8888 \
  -e JUPYTER_TOKEN="$(openssl rand -hex 24)" \
  -v ~/skylab:/home/astronaut/skylab \
  curious-astronaut-kernel
docker exec skylab-kernel printenv JUPYTER_TOKEN   # the token, for Settings
```

Then in the app: **Settings → Skylab → Jupyter server**, address
`http://127.0.0.1:8888` and the token, then **Check**. Notebooks opened from
then on run in the container (one already open keeps its kernel until it's
closed). Nova's run-mode warning changes to say where its code runs. To go
back, empty the address.

Three things to know:

- **Mount your Skylab folder at `/home/astronaut/skylab`.** That's the
  server's root, and a notebook's kernel starts in the folder matching its
  own, so relative paths (`pd.read_csv("data.csv")`) work as on your
  machine. A server that mounts nothing still runs code, but it can't see
  your files. If you set a different Skylab folder in Settings, mount that
  one.
- **The token is the key to that container.** Anyone who has it and can
  reach the port can run code there, so publish the port on `127.0.0.1`
  only, as above, and keep the token like an API key (Skylab masks it in
  Settings and stores it in `config.json`).
- **What the code can reach:** the container's own files, your mounted
  Skylab folder, and the network. Not your API keys, the app's `data/`, or
  the rest of your disk.

**With the app in Docker too**, mount the same Skylab folder into both and
put them on one network, so the app reaches the kernel by name:

```bash
docker network create skylab
docker run -d --name skylab-kernel --network skylab \
  -e JUPYTER_TOKEN=… -v ~/skylab:/home/astronaut/skylab curious-astronaut-kernel
docker run -d --name curious-astronaut --network skylab \
  -p 127.0.0.1:5000:5000 -v curious-astronaut-home:/home/astronaut \
  -v ~/skylab:/home/astronaut/skylab curious-astronaut
```

and give Settings `http://skylab-kernel:8888`. Check warns that this is plain
http off the app's machine; on a private Docker network that only the two
containers share, that's fine.

**Running it elsewhere**, a GPU machine or your own AWS, is the same image
and the same two settings. Reach it over `https` or a tunnel (SSH, SSM) to
`127.0.0.1`, never plain http across a network: the token and your code
would travel readable. The AWS recipe is Skylab's stage 8 in `OnePager.md`;
until then the server has to mount, or sync, your Skylab folder itself.

### What's in the image

Built with the `pdf`, `corpus` and `lab` extras (PDF figures, the offline S2
corpus, Skylab's notebooks); about 850 MB uncompressed. Not `sources` (search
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
notebooks' packages from PyPI, the same unprivileged uid 1000, and the
server's root at `/home/astronaut/skylab`. It sits before the runtime stage
in the file, so a plain `docker build` still builds the app.

**How it's verified.** `test/test_packaging.py` checks the `.dockerignore`
exclusions, that the Dockerfile's uv is the one `.tool-versions` pins, that
the kernel image installs every package the notebooks' own Python does, and
that the app is still the default target. CI's `docker` job
(`.github/workflows/ci.yml`) builds the image, starts it and waits for
`/api/health`, then builds the kernel image, starts it with a token and asks
it for its kernels, since nothing else ever builds either.
