import { UsrPreference } from 'picsur-shared/dist/dto/usr-preferences.enum';
export const UsrPreferenceFriendlyNames: Record<UsrPreference, string> = {
  [UsrPreference.KeepOriginal]: '保留上传原图',
};
export const UsrPreferenceHelpText: Record<UsrPreference, string> = {
  [UsrPreference.KeepOriginal]:
    '额外保存原始文件，可能包含 EXIF 位置信息，并占用更多空间。',
};
