import { ChangeEvent, useEffect, useRef, useState } from 'react'

const PHOTO_TYPES = 'image/jpeg,image/png,image/webp'

type PhotoUploadControlProps = {
  file: File | null
  inputLabel: string
  selectLabel: string
  previewAlt: string
  confirmLabel: string
  pendingLabel: string
  pending: boolean
  disabled?: boolean
  className?: string
  onSelect: (file: File) => void
  onConfirm: () => void
}

export function PhotoUploadControl({
  file,
  inputLabel,
  selectLabel,
  previewAlt,
  confirmLabel,
  pendingLabel,
  pending,
  disabled = false,
  className = '',
  onSelect,
  onConfirm,
}: PhotoUploadControlProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function openPhotoPicker() {
    inputRef.current?.click()
  }

  function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (nextFile) onSelect(nextFile)
  }

  return (
    <div className={`photo-upload-control ${file ? 'has-preview' : ''} ${className}`.trim()}>
      <input
        ref={inputRef}
        hidden
        aria-label={inputLabel}
        type="file"
        accept={PHOTO_TYPES}
        disabled={disabled || pending}
        onChange={selectPhoto}
      />
      {!file && (
        <button className="button primary small" type="button" disabled={disabled || pending} onClick={openPhotoPicker}>
          {selectLabel}
        </button>
      )}
      {file && (
        <div className="photo-upload-preview">
          {previewUrl && <img src={previewUrl} alt={previewAlt} />}
          <div className="photo-upload-review">
            <p>写真を選択しました。内容を確認して送信してください。</p>
            <div className="photo-upload-actions">
              <button className="button secondary small" type="button" disabled={pending} onClick={openPhotoPicker}>
                写真を選び直す
              </button>
              <button className="button primary small" type="button" disabled={pending} onClick={onConfirm}>
                {pending ? pendingLabel : confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
