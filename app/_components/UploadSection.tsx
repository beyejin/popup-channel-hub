interface Props {
  name: string;
  onNameChange: (name: string) => void;
  onUpload: (files: FileList | null) => void;
}

export function UploadSection({ name, onNameChange, onUpload }: Props) {
  return (
    <section className="upload">
      <label>
        내 이름 또는 슬랙 ID{" "}
        <input
          value={name}
          onChange={(event) => {
            onNameChange(event.target.value);
          }}
        />
      </label>
      <label className="uploadButton">
        대화 파일 올리기
        <input
          type="file"
          accept=".txt,.json"
          multiple
          onChange={(event) => {
            onUpload(event.target.files);
            event.target.value = "";
          }}
        />
      </label>
      <span>카카오톡 TXT · 슬랙 JSON</span>
    </section>
  );
}
