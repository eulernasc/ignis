"""Local upgrade kit: never uploads. Do not run on unapproved machines."""
import hashlib,json,subprocess,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent
VENV=ROOT/".venv"
PY=VENV/("Scripts/python.exe" if sys.platform=="win32" else "bin/python")
MARK=ROOT/".prepared-v2"
FILES=("launcher.py","kumo-private.py","score-private.py","IGNIS-KUMO.cmd","README.md")
def checked():
    m=json.loads((ROOT/"manifest-v2.json").read_text(encoding="utf-8"))
    if m.get("schema")!="ignis-private-kit-v2" or set(m.get("files",{}))!=set(FILES):
        raise RuntimeError("Manifesto inválido")
    for name in FILES:
        if hashlib.sha256((ROOT/name).read_bytes()).hexdigest()!=m["files"][name]:
            raise RuntimeError("Integridade divergente")
    return hashlib.sha256((ROOT/"manifest-v2.json").read_bytes()).hexdigest()
def call(args):subprocess.run([str(v) for v in args],cwd=ROOT,check=True)
def verify(digest):
    if not PY.exists():
        print("Ambiente não encontrado. Extraia a atualização na pasta do kit já preparado ou use a preparação autorizada.")
        return
    if input("Confirma ambiente autorizado e isolado da rede para teste fictício? Digite SIM: ").strip()!="SIM":return
    call([PY,ROOT/"score-private.py","--self-test"])
    call([PY,ROOT/"kumo-private.py","--self-test"])
    MARK.write_text(digest,encoding="utf-8")
    print("Ambiente existente validado sem reinstalar. Opções 2 e 3 liberadas.")
def prepare(digest):
    if input("Baixar apenas dependências e pesos públicos em ambiente autorizado? Digite SIM: ").strip()!="SIM":return
    if not PY.exists():call([sys.executable,"-m","venv",VENV])
    call([PY,"-m","pip","install","--index-url","https://download.pytorch.org/whl/cpu","torch==2.7.1"])
    call([PY,"-m","pip","install","structured-data-models==0.2.1","pandas","scikit-learn==1.7.2"])
    call([PY,ROOT/"score-private.py","--prepare"])
    print("Preparação concluída. Isole a rede e use a opção 1 para validar.")
def run(digest,forecast):
    if not PY.exists() or not MARK.exists() or MARK.read_text(encoding="utf-8")!=digest:
        print("Valide o ambiente com a opção 1 antes de processar dados.");return
    if input("Confirma autorização corporativa e ambiente isolado da rede? Digite SIM: ").strip()!="SIM":return
    from tkinter import Tk,filedialog
    root=Tk();root.withdraw()
    try:
        src=filedialog.askopenfilename(title="Selecione o pacote local autorizado",filetypes=[("JSON","*.json")])
        if not src:return
        dst=filedialog.asksaveasfilename(title="Salvar previsão CONFIDENCIAL local" if forecast else "Salvar métricas agregadas",initialdir=str(Path(src).parent),initialfile="ignis-previsao-privada.json" if forecast else "ignis-kumo-metricas.json",defaultextension=".json",filetypes=[("JSON","*.json")])
        if not dst:return
    finally:root.destroy()
    if Path(src).resolve()==Path(dst).resolve() or Path(dst).exists():raise ValueError("Escolha destino novo")
    call([PY,ROOT/("score-private.py" if forecast else "kumo-private.py"),"--input",src,"--out",dst])
    print("Concluído. A previsão é CONFIDENCIAL e deve permanecer local." if forecast else "Concluído. Compartilhe apenas métricas agregadas se autorizado.")
def main():
    digest=checked()
    if "--check" in sys.argv:print("Integridade conferida. Nenhum acesso a dados.");return
    if sys.version_info[:2]!=(3,11):raise RuntimeError("Use Python 3.11 autorizado")
    print("IGNIS | Kumo privado V2, CPU\\n1 - Validar ambiente instalado (offline, fictício)\\n2 - Comparar histórico (offline)\\n3 - Gerar previsão semanal (offline, confidencial)\\n4 - Preparar ambiente novo (pesos públicos)\\n0 - Sair".replace("\\n","\n"))
    choice=input("Opção: ").strip()
    if choice=="1":verify(digest)
    elif choice=="2":run(digest,False)
    elif choice=="3":run(digest,True)
    elif choice=="4":prepare(digest)
if __name__=="__main__":
    try:main()
    except (OSError,ValueError,RuntimeError,subprocess.CalledProcessError) as exc:
        print("Falha:",type(exc).__name__,". Verifique localmente; não envie arquivos privados.")
        raise SystemExit(1)
