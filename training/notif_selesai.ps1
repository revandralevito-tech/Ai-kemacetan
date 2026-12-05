# Tunggu sampai pipeline menulis SELESAI di logs\status.txt, lalu tampilkan notifikasi Windows.
#   powershell -ExecutionPolicy Bypass -File notif_selesai.ps1
# Bisa dijalankan tersembunyi (jendela boleh ditutup):
#   Start-Process powershell -WindowStyle Hidden -ArgumentList '-ExecutionPolicy','Bypass','-File','notif_selesai.ps1'
$status = Join-Path $PSScriptRoot 'logs\status.txt'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

Write-Host "Menunggu SELESAI di $status ... (Ctrl+C untuk berhenti)"
# Harus peka huruf besar dan di awal baris: "langkah3 selesai" bukan tanda pipeline tamat.
while (-not ((Test-Path $status) -and (Select-String -Path $status -Pattern '^SELESAI' -CaseSensitive -Quiet))) {
    Start-Sleep 30
}

# Ringkasan: baris terakhir hasil_atcs.csv (hitungan yolov8m)
$csv = Join-Path $PSScriptRoot 'hasil_atcs.csv'
$isi = if (Test-Path $csv) { "Hasil: " + (Get-Content $csv -Tail 1) } else { 'hasil_atcs.csv tidak ditemukan, cek logs\' }

# Notifikasi di pojok layar
$ikon = New-Object System.Windows.Forms.NotifyIcon
$ikon.Icon = [System.Drawing.SystemIcons]::Information
$ikon.Visible = $true
$ikon.ShowBalloonTip(15000, 'Pipeline kemacetan selesai', $isi, 'Info')

# Bunyi + kotak pesan supaya tidak terlewat
[System.Media.SystemSounds]::Asterisk.Play()
[System.Windows.Forms.MessageBox]::Show("Training dan hitungan kendaraan sudah selesai.`n`n$isi`n`nLanjut: buka index.html lalu impor hasil_atcs.csv.",
    'Pipeline kemacetan selesai', 'OK', 'Information') | Out-Null
$ikon.Dispose()
