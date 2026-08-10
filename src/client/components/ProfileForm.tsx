import { FormEvent, useState } from 'react'
import type { ProfileInput } from '../../shared/types'
import { experienceLabel, styleLabel } from '../utils'

const experiences: ProfileInput['photoExperience'][] = ['lt_1', '1_4', '5_9', 'gte_10']
const styles: ProfileInput['photoStyles'] = ['natural', 'dramatic', 'nostalgic', 'pop', 'minimal']
const genders = [['male', '男性'], ['female', '女性'], ['undisclosed', '回答しない']] as const
const birthDecades: ProfileInput['birthDecade'][] = [1970, 1980, 1990, 2000]

const defaultProfile: ProfileInput = {
  nickname: '',
  photoExperience: '1_4',
  photoStyles: ['natural'],
  gender: 'undisclosed',
  prefersSameGender: false,
  birthDecade: 1990,
}

type ProfileFormProps = {
  initialValue?: ProfileInput
  className: string
  submitLabel: string
  pendingLabel: string
  pending: boolean
  error?: Error | null
  successMessage?: string
  finePrint?: string
  birthDecadeReadOnly?: boolean
  onChange?: () => void
  onSubmit: (profile: ProfileInput) => void
}

export function ProfileForm({
  initialValue,
  className,
  submitLabel,
  pendingLabel,
  pending,
  error,
  successMessage,
  finePrint,
  birthDecadeReadOnly = false,
  onChange,
  onSubmit,
}: ProfileFormProps) {
  const [nickname, setNickname] = useState(initialValue?.nickname ?? defaultProfile.nickname)
  const [photoExperience, setPhotoExperience] = useState(initialValue?.photoExperience ?? defaultProfile.photoExperience)
  const [photoStyles, setPhotoStyles] = useState<ProfileInput['photoStyles']>(() => [...(initialValue?.photoStyles ?? defaultProfile.photoStyles)])
  const [gender, setGender] = useState(initialValue?.gender ?? defaultProfile.gender)
  const [prefersSameGender, setPrefersSameGender] = useState(initialValue?.prefersSameGender ?? defaultProfile.prefersSameGender)
  const [birthDecade, setBirthDecade] = useState(initialValue?.birthDecade ?? defaultProfile.birthDecade)

  function submit(event: FormEvent) {
    event.preventDefault()
    onSubmit({ nickname, photoExperience, photoStyles, gender, prefersSameGender, birthDecade })
  }

  return (
    <form className={className} onSubmit={submit}>
      <label className="field"><span>ニックネーム</span><input name="nickname" value={nickname} onChange={(event) => { onChange?.(); setNickname(event.target.value) }} maxLength={30} required placeholder="みんなに表示する名前" /></label>
      <fieldset><legend>写真歴</legend><div className="choice-grid two">{experiences.map((value) => <label className="choice" key={value}><input type="radio" name="experience" value={value} checked={photoExperience === value} onChange={() => { onChange?.(); setPhotoExperience(value) }} /><span>{experienceLabel[value]}</span></label>)}</div></fieldset>
      <fieldset><legend>好きな写真の雰囲気 <small>複数選択できます</small></legend><div className="choice-grid">{styles.map((value) => <label className="choice" key={value}><input type="checkbox" checked={photoStyles.includes(value)} onChange={(event) => { onChange?.(); setPhotoStyles(event.target.checked ? [...photoStyles, value] : photoStyles.filter((item) => item !== value)) }} /><span>{styleLabel[value]}</span></label>)}</div></fieldset>
      <fieldset><legend>性別</legend><div className="choice-grid three">{genders.map(([value, label]) => <label className="choice" key={value}><input type="radio" name="gender" checked={gender === value} onChange={() => { onChange?.(); setGender(value); if (value === 'undisclosed') setPrefersSameGender(false) }} /><span>{label}</span></label>)}</div></fieldset>
      <label className={`toggle-row ${gender === 'undisclosed' ? 'disabled' : ''}`}><span><b>同性の参加者を希望する</b><small>グループに同性が1名以上いる条件になります</small></span><input type="checkbox" checked={prefersSameGender} disabled={gender === 'undisclosed'} onChange={(event) => { onChange?.(); setPrefersSameGender(event.target.checked) }} /></label>
      {birthDecadeReadOnly ? <div className="field"><span>生まれた年代</span><p className="profile-readonly">{birthDecade}年代</p></div> : <label className="field"><span>生まれた年代</span><select value={birthDecade} onChange={(event) => { onChange?.(); setBirthDecade(Number(event.target.value) as ProfileInput['birthDecade']) }}>{birthDecades.map((value) => <option key={value} value={value}>{value}年代</option>)}</select></label>}
      {error && <p className="error-banner" role="alert">{error.message}</p>}
      {successMessage && <p className="success-banner" role="status">{successMessage}</p>}
      <button className="button primary" disabled={!nickname.trim() || photoStyles.length === 0 || pending}>{pending ? pendingLabel : submitLabel}</button>
      {finePrint && <p className="fine-print">{finePrint}</p>}
    </form>
  )
}
