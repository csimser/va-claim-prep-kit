# SETUP GUIDE — From Zero to Running

This guide takes you from a fresh computer to a working setup: the Linux
environment (WSL, Windows only), Node.js, Claude Code, and the tools the
redaction script needs.

Work top to bottom. You only do this ONCE.

> **Do you even need WSL?** Only on **Windows**. On **Mac** or **Linux**, skip to
> the "MAC" or "LINUX" section near the bottom — your setup is much shorter.

---

## HOW TO READ THIS GUIDE

Every step is one of two kinds, and each is labeled:

- 🖥️ **COMMAND** — a block you **copy and paste** into the terminal, then press
  Enter. You never have to type or figure out a command yourself. Paste the whole
  block at once, even when it's several lines.

- ✋ **MANUAL STEP (not a command)** — something you do with your hands: click a
  button, restart the computer, type a password, drag a file. **Do not paste
  these descriptions into the terminal.** They will not work.

If a block needs a value only you know, the placeholder is shown in `CAPITALS`
with a one-line note directly underneath it.

---

## BEFORE YOU START — the account requirement

✋ **MANUAL STEP (not a command):** Set up a **paid Claude account (Pro or
higher)** at **https://claude.com** before you begin.

**Claude Code requires a PAID Claude account.** There is no free tier that runs
this kit. Do this first so you're not stopped halfway through the install.

Also know going in: **analyzing a full medical record set is token-intensive.**
A large record set may require a higher usage tier or additional purchased usage
to complete the analysis in one pass, and you may hit usage limits mid-run. The
batch design in `prompts/ANALYSIS_PROMPT.md` exists partly to work within those
limits — it appends results as it goes, so you can stop and resume rather than
starting over. Check current plans and pricing at https://claude.com.

---

## PART 1 — INSTALL WSL (Windows only)

WSL (Windows Subsystem for Linux) runs Linux inside Windows. It's the cleanest
way to get the tools this kit needs.

**Requirements:** Windows 10 (version 2004 or newer) or Windows 11.

### Step 1 — Open PowerShell as Administrator

✋ **MANUAL STEP (not a command):**

1. Click **Start**, type `PowerShell`
2. **Right-click** "Windows PowerShell" → choose **Run as administrator**
3. Click **Yes** when Windows asks for permission

> This one cannot be a command — a normal terminal can't grant itself
> administrator rights. WSL will fail to install without it.

### Step 2 — Install WSL

🖥️ **COMMAND — paste into the blue PowerShell window:**

```powershell
wsl --install
```

This installs WSL and Ubuntu automatically. Let it finish.

### Step 3 — Restart your computer

✋ **MANUAL STEP (not a command):** Restart Windows now.

**This is required. WSL will not work until you reboot.**

If you'd rather trigger the restart from the keyboard, the PowerShell command
below does it. ⚠️ **It restarts immediately with no confirmation — save and close
your work first.**

🖥️ **COMMAND (optional) — paste into PowerShell:**

```powershell
Restart-Computer
```

### Step 4 — Create your Ubuntu username and password

✋ **MANUAL STEP (not a command):**

After the reboot, Ubuntu opens on its own. If it doesn't, find **Ubuntu** in your
Start menu and open it. The first launch takes a minute, then it asks you to
create:

- A **username** — lowercase, no spaces
- A **password** — **you will NOT see characters as you type.** That is normal
  and not a bug. Type it, press Enter, then type it again to confirm.

**Write that password down.** You need it every time you install software.

> This can't be a command — it's a one-time prompt from Ubuntu itself, and it
> won't continue until you answer it.

### Step 5 — Update Ubuntu

🖥️ **COMMAND — paste into the Ubuntu terminal:**

```bash
sudo apt update && sudo apt upgrade -y
```

It asks for the password you just made (invisible as you type). Let it finish —
this can take several minutes on a fresh install.

---

## PART 2 — INSTALL NODE.JS

Claude Code runs on Node.js. Install it with nvm, which avoids the permission
errors a system-wide Node install causes.

### Step 6 — Install nvm and Node.js in one go

🖥️ **COMMAND — paste this entire block at once:**

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
nvm install --lts
nvm use --lts
```

**You do not need to close and reopen the terminal.** The middle two lines load
nvm into the session you're already in, which is the step people usually miss.

> ⚠️ **Verify this version number.** The `v0.40.1` part changes over time. If the
> first line fails, check the current release at https://github.com/nvm-sh/nvm
> and replace `v0.40.1` with the version shown there.

### Step 7 — Verify Node installed

🖥️ **COMMAND:**

```bash
node --version && npm --version
```

Both should print a version number (for example `v22.11.0` and `10.9.0`). If you
get "command not found", run this to reload nvm, then try again:

```bash
export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
```

---

## PART 3 — INSTALL CLAUDE CODE

### Step 8 — Install Claude Code

> ⚠️ **Verify this before running it.** Go to **https://docs.claude.com** and
> find the current Claude Code install instructions. The npm command below has
> been the standard method, but install methods change and **the official docs
> are authoritative, not this file.**

🖥️ **COMMAND:**

```bash
npm install -g @anthropic-ai/claude-code
```

### Step 9 — Verify it installed

🖥️ **COMMAND:**

```bash
claude --version
```

If that prints a version, you're good. If it says "command not found", run this
to refresh your shell, then try again:

```bash
source ~/.bashrc
```

### Step 10 — Log in

🖥️ **COMMAND — starts Claude Code:**

```bash
claude
```

✋ **MANUAL STEP (not a command):** The first run walks you through logging in to
your **paid** Anthropic account. It usually prints a link to open in your
browser. Open it, authorize, and come back to the terminal.

🖥️ **COMMAND — once you're logged in, type this inside Claude Code to exit:**

```
/exit
```

> The browser authorization genuinely can't be automated — it's a login, and it
> has to be you doing it.

---

## PART 4 — INSTALL THE REDACTION TOOL DEPENDENCIES

`redact.py` needs an OCR engine (Tesseract), PDF utilities (Poppler), and a few
Python libraries.

### Step 11 — Install the system tools

🖥️ **COMMAND:**

```bash
sudo apt install -y tesseract-ocr poppler-utils python3-pip
```

### Step 12 — Install the Python libraries

🖥️ **COMMAND — paste the whole block; it handles both cases automatically:**

```bash
python3 -m pip install pymupdf pytesseract pdf2image pillow \
  || python3 -m pip install --break-system-packages pymupdf pytesseract pdf2image pillow
```

Newer Ubuntu versions reject the plain install with an "externally managed
environment" error. The second half of that block retries with the flag that
fixes it, so **you don't have to work out which case you're in** — just paste it.

<details>
<summary><strong>Optional: use a virtual environment instead</strong> (click to expand — most people don't need this)</summary>

If you'd rather keep these libraries isolated from your system Python:

🖥️ **COMMAND:**

```bash
sudo apt install -y python3-venv
python3 -m venv ~/.venvs/redact
source ~/.venvs/redact/bin/activate
python3 -m pip install pymupdf pytesseract pdf2image pillow
```

⚠️ **If you use the venv route, you must run this line in every new terminal
before running `redact.py`:**

```bash
source ~/.venvs/redact/bin/activate
```

To make that automatic, run this once instead:

```bash
echo 'source ~/.venvs/redact/bin/activate' >> ~/.bashrc
```

</details>

---

## PART 5 — VERIFY EVERYTHING

**Run these one at a time and read the output** — that's the whole point of this
part, so they are deliberately not merged into one block.

### Step 13 — Check Tesseract

🖥️ **COMMAND:**

```bash
tesseract --version
```

Should print a version number, for example `tesseract 5.3.0`.

### Step 14 — Check the Python libraries

🖥️ **COMMAND:**

```bash
python3 -c "import fitz, pytesseract, pdf2image, PIL; print('all libraries OK')"
```

Must print exactly `all libraries OK`. If it names a missing module, go back to
Step 12.

### Step 15 — Verify the redaction tool actually works

The kit ships with a test suite that runs against **synthetic fake-identity
fixtures** — it never touches your real records.

🖥️ **COMMAND — run from inside the kit folder:**

```bash
cd ~/va-claim-kit && python3 test_redact.py
```

This is the honest way to confirm the tool works on *your* machine, with *your*
Tesseract version, before you trust it with anything real. **If tests fail, fix
that before redacting anything.**

---

## PART 6 — SET UP YOUR WORKING FOLDER

### Step 16 — Create the folder and go to it

🖥️ **COMMAND:**

```bash
mkdir -p ~/va-claim-kit && cd ~/va-claim-kit && pwd
```

`pwd` prints the full path so you can see exactly where you are.

Keep the whole `va-claim-kit` folder together — the scripts create their working
folders next to themselves, and the prompts refer to those paths.

### Step 17 — Get the kit files and your PDFs into WSL

🖥️ **COMMAND — opens this exact folder in Windows File Explorer:**

```bash
cd ~/va-claim-kit && explorer.exe .
```

✋ **MANUAL STEP (not a command):** A normal Windows Explorer window opens. Drag
the kit files (and later your PDFs) into it.

> **This replaces the old "figure out your username and paste a path" step.** You
> no longer need to know your Ubuntu username or your distro name — the command
> opens the right folder for you.

<details>
<summary><strong>If <code>explorer.exe</code> doesn't work</strong> (click to expand)</summary>

🖥️ **COMMAND — prints the exact Windows path to paste into File Explorer's
address bar:**

```bash
echo "\\\\wsl.localhost\\$WSL_DISTRO_NAME\\home\\$USER\\va-claim-kit"
```

This fills in your real distro name and username automatically — copy the line it
prints, paste it into the File Explorer address bar, and press Enter.

</details>

<details>
<summary><strong>Prefer to copy the files with a command instead of dragging?</strong> (click to expand)</summary>

🖥️ **COMMAND — lists your Windows user folders so you can see your Windows
username:**

```bash
ls /mnt/c/Users/
```

🖥️ **COMMAND — copies a downloaded kit from your Windows Downloads folder:**

```bash
cp -r "/mnt/c/Users/WINDOWSNAME/Downloads/va-claim-kit/." ~/va-claim-kit/
```

**Replace `WINDOWSNAME`** with your Windows username from the command above.

</details>

### Step 18 — First run of the redaction tool

🖥️ **COMMAND:**

```bash
cd ~/va-claim-kit && python3 redact.py
```

✋ **MANUAL STEP (not a command):** The script prints its disclaimer and waits.
**Type `I UNDERSTAND` and press Enter** to continue. It will not proceed
otherwise — that's deliberate.

It then creates an `originals/` folder and tells you exactly where it is,
including the `\\wsl.localhost\` path if you're on WSL.

🖥️ **COMMAND — opens the `originals/` folder so you can drag your PDFs in:**

```bash
explorer.exe ~/va-claim-kit/originals
```

Then run Step 18's command again to process them.

---

## MAC — SHORTER SETUP (no WSL)

### Step M1 — Install Homebrew

🖥️ **COMMAND:**

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

Skip this if you already have Homebrew. Verify the current command at
https://brew.sh if it fails.

✋ **MANUAL STEP (not a command):** Homebrew asks for your Mac password and may
prompt you to install Apple's Command Line Tools. Say yes and let it finish.

🖥️ **COMMAND — on Apple Silicon Macs, add Homebrew to your PATH in this session:**

```bash
eval "$(/opt/homebrew/bin/brew shellenv)"
```

### Step M2 — Install the tools

🖥️ **COMMAND — paste the whole block:**

```bash
brew install tesseract poppler node
python3 -m pip install pymupdf pytesseract pdf2image pillow \
  || python3 -m pip install --break-system-packages pymupdf pytesseract pdf2image pillow
```

### Step M3 — Install Claude Code

> ⚠️ **Confirm the current install command** at https://docs.claude.com before
> running this.

🖥️ **COMMAND:**

```bash
npm install -g @anthropic-ai/claude-code
```

### Step M4 — Log in

🖥️ **COMMAND:**

```bash
claude
```

✋ **MANUAL STEP (not a command):** Authorize in the browser when prompted, then
type `/exit` in Claude Code to leave.

### Step M5 — Verify (run one at a time and read each result)

🖥️ **COMMAND:**

```bash
tesseract --version
```

🖥️ **COMMAND:**

```bash
python3 -c "import fitz, pytesseract, pdf2image, PIL; print('all libraries OK')"
```

🖥️ **COMMAND:**

```bash
cd ~/va-claim-kit && python3 test_redact.py
```

### Step M6 — First run

🖥️ **COMMAND:**

```bash
cd ~/va-claim-kit && python3 redact.py
```

✋ **MANUAL STEP (not a command):** Type `I UNDERSTAND` when prompted.

🖥️ **COMMAND — opens the `originals/` folder in Finder:**

```bash
open ~/va-claim-kit/originals
```

---

## LINUX — SHORTER SETUP (no WSL)

Debian/Ubuntu commands shown. Adjust the package manager for your distro
(`dnf`, `pacman`, etc.).

### Step L1 — Install the system tools

🖥️ **COMMAND — paste the whole block:**

```bash
sudo apt update
sudo apt install -y tesseract-ocr poppler-utils python3-pip curl
python3 -m pip install pymupdf pytesseract pdf2image pillow \
  || python3 -m pip install --break-system-packages pymupdf pytesseract pdf2image pillow
```

### Step L2 — Install Node.js

🖥️ **COMMAND — paste the whole block (same nvm method as Part 2):**

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
nvm install --lts
nvm use --lts
```

> ⚠️ **Verify the `v0.40.1` version number** at https://github.com/nvm-sh/nvm.

### Step L3 — Install Claude Code

> ⚠️ **Confirm the current install command** at https://docs.claude.com.

🖥️ **COMMAND:**

```bash
npm install -g @anthropic-ai/claude-code
```

### Step L4 — Log in

🖥️ **COMMAND:**

```bash
claude
```

✋ **MANUAL STEP (not a command):** Authorize in the browser, then type `/exit`.

### Step L5 — Verify (run one at a time and read each result)

🖥️ **COMMAND:**

```bash
tesseract --version
```

🖥️ **COMMAND:**

```bash
python3 -c "import fitz, pytesseract, pdf2image, PIL; print('all libraries OK')"
```

🖥️ **COMMAND:**

```bash
cd ~/va-claim-kit && python3 test_redact.py
```

### Step L6 — First run

🖥️ **COMMAND:**

```bash
cd ~/va-claim-kit && python3 redact.py
```

✋ **MANUAL STEP (not a command):** Type `I UNDERSTAND` when prompted.

---

## QUICK REFERENCE — everyday commands

| Command | What it does |
|---|---|
| `cd ~/va-claim-kit` | Go to the kit folder |
| `claude` | Start Claude Code in the current folder |
| `/exit` | Quit Claude Code (type inside Claude Code) |
| `python3 redact.py` | Run the redaction tool |
| `python3 test_redact.py` | Run the redaction tests (fake fixtures only) |
| `python3 fetch_38cfr.py` | Download the VA rating schedule locally |
| `ls` | List files in the current folder |
| `pwd` | Show the current folder's full path |
| `source ~/.bashrc` | Fix "command not found" right after an install |
| `explorer.exe .` | (WSL) Open the current folder in Windows File Explorer |
| `wsl -l -v` | (PowerShell) List your installed WSL distros |

---

## FILE LOCATIONS (easy to forget on WSL)

🖥️ **COMMAND — prints your own WSL folder as Windows sees it:**

```bash
echo "\\\\wsl.localhost\\$WSL_DISTRO_NAME\\home\\$USER"
```

- **Your WSL files, seen from Windows:** run the command above (it fills in your
  real distro name and username)
- **Your Windows files, seen from WSL:** `/mnt/c/Users/YourWindowsName/`
- Keep working files **inside WSL** (`~/va-claim-kit`), not in `/mnt/c/`. Working
  across the `/mnt/c/` boundary is dramatically slower, and OCR on hundreds of
  pages is slow enough already.

---

## TROUBLESHOOTING

| Problem | Fix |
|---|---|
| `wsl: command not found` | Your Windows is too old. Update to Win 10 version 2004+ or Win 11. |
| `claude: command not found` after install | Run `source ~/.bashrc`, then try again. |
| `node: command not found` after Step 6 | Run `export NVM_DIR="$HOME/.nvm"; [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"` |
| npm permission / `EACCES` errors | You installed Node some other way. Use the nvm block in Step 6. |
| pip "externally managed environment" | The block in Step 12 already handles this — make sure you pasted **both** lines. |
| `ModuleNotFoundError: No module named 'fitz'` | Re-run Step 12. The package is `pymupdf`; the import name is `fitz`. |
| Errors about tesseract / OCR does nothing | You skipped Step 11. Run `sudo apt install -y tesseract-ocr poppler-utils`. |
| `explorer.exe: command not found` | Use the fallback block in Step 17 to print the path instead. |
| Can't find your files from Windows | Run the path command in FILE LOCATIONS above — it fills in your details for you. |
| Redaction is very slow | Expected. OCR at 300 DPI on scanned records is genuinely slow — plan on minutes per large file, and let it run. |
| `fetch_38cfr.py` fails or stops early | Not a problem with your setup — government endpoints throttle and change. It keeps what it downloaded and prints fallback instructions; the kit works without it. |

---

## THINGS TO VERIFY AGAINST OFFICIAL SOURCES (they change)

These will go stale before anything else in this guide does. Check them rather
than trusting this file:

- **The Claude Code install command** (Steps 8, M3, L3) — https://docs.claude.com
- **The nvm version number** (Steps 6, L2) — https://github.com/nvm-sh/nvm
- **The Homebrew install command** (Step M1) — https://brew.sh
- **Claude plans and pricing** — https://claude.com

Everything else here has worked the same way for years.
