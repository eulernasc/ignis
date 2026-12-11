"""Local launcher. Does not install automatically, upload data or change Firebase."""
import hashlib,json,subprocess,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent
RUNNER=ROOT/"kumo-private.py"
VENV=ROOT/".venv"
PY=VENV/("Scripts/python.exe" if sys.platform=="win32" else "bin/python")
MARK=ROOT/".prepared"
def checked_runner():
    manifest=json.loads((ROOT/"manifest.json").read_text(encoding="utf-8"))
    if hashlib.sha256(RUNNER.read_bytes()).hexdigest()!=manifest["sha256"]:
        raise RuntimeError("Integridade do executor divergente. Não execute.")
    return manifest["sha256"]
def call(args):
    subprocess.run([str(v) for v in args],cwd=ROOT,check=True)
def prepare(digest):
    if input("Preparação baixa dependências e pesos públicos. Não lê dados reais. Ambiente autorizado? Digite SIM: ").strip()!="SIM":
        return
    if not PY.exists():call([sys.executable,"-m","venv",VENV])
    call([PY,"-m","pip","install","--index-url","https://download.pytorch.org/whl/cpu","torch==2.7.1"])
    call([PY,"-m","pip","install","structured-data-models==0.2.1","pandas","scikit-learn==1.7.2"])
    call([PY,RUNNER,"--prepare"])
    MARK.write_text(digest,encoding="utf-8")
    print("Preparação concluída. Para processar dados reais, use ambiente autorizado e desconectado.")
def run(digest):
    if not PY.exists() or not MARK.exists() or MARK.read_text(encoding="utf-8")!=digest:
        print("Prepare este kit antes da análise.")
        return
    if input("Confirma autorização corporativa e ambiente isolado da rede? Digite SIM: ").strip()!="SIM":
        return
    # A file chooser avoids shell interpretation and does not copy the dataset to the toolkit.
    from tkinter import Tk,filedialog
    root=Tk();root.withdraw()
    try:
        src=filedialog.askopenfilename(title="Selecione o pacote local autorizado",filetypes=[("Pacote JSON","*.json")])
        if not src:return
        dst=filedialog.asksaveasfilename(title="Salvar somente métricas agregadas",initialdir=str(Path(src).parent),initialfile="ignis-kumo-metricas.json",defaultextension=".json",filetypes=[("JSON","*.json")])
        if not dst:return
    finally:root.destroy()
    if Path(src).resolve()==Path(dst).resolve():raise ValueError("Não sobrescreva a entrada")
    call([PY,RUNNER,"--input",src,"--out",dst])
    print("Concluído. Compartilhe somente métricas agregadas se a empresa autorizar.")
def main():
    digest=checked_runner()
    if "--check" in sys.argv:
        print("Integridade conferida. Nenhum acesso a dados.")
        return
    if sys.version_info[:2]!=(3,11):raise RuntimeError("Use Python 3.11 autorizado.")
    print("IGNIS | Kumo privado, CPU\n1 - Preparar ambiente (somente dados fictícios)\n2 - Comparar modelos offline\n0 - Sair")
    choice=input("Opção: ").strip()
    if choice=="1":prepare(digest)
    elif choice=="2":run(digest)
if __name__=="__main__":
    try:main()
    except (OSError,ValueError,RuntimeError,subprocess.CalledProcessError) as exc:
        print("Falha:",type(exc).__name__,". Verifique o ambiente autorizado e o log local; não envie dados privados.")
        raise SystemExit(1)
