Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'SilentlyContinue'
$ProjectDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Port = 8877
$StudioUrl = "http://127.0.0.1:$Port/studio/"
$HealthUrl = "http://127.0.0.1:$Port/api/health"

$script:ServerProc = $null
$script:LatestHealth = $null

function New-MacDeckIcon {
    $bmp = New-Object System.Drawing.Bitmap 32, 32
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $b1 = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 56, 189, 248))
    $b2 = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 148, 163, 184))
    $b3 = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 16, 185, 129))

    $g.FillRectangle($b1, 3, 3, 11, 11)
    $g.FillRectangle($b2, 18, 3, 11, 11)
    $g.FillRectangle($b2, 3, 18, 11, 11)
    $g.FillRectangle($b3, 18, 18, 11, 11)
    $g.Dispose()

    $hIcon = $bmp.GetHicon()
    return [System.Drawing.Icon]::FromHandle($hIcon)
}

function Get-Health {
    try {
        return Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2 -Method Get
    } catch {
        return $null
    }
}

function Stop-OwnedServer {
    if ($null -ne $script:ServerProc -and -not $script:ServerProc.HasExited) {
        try { $script:ServerProc.Kill() } catch {}
    }
    $script:ServerProc = $null
}

function Start-MacDeckServer {
    Stop-OwnedServer
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'node'
    $psi.Arguments = 'server/index.js'
    $psi.WorkingDirectory = $ProjectDir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    try {
        $script:ServerProc = [System.Diagnostics.Process]::Start($psi)
    } catch {
        [System.Windows.Forms.MessageBox]::Show("No se pudo iniciar Node.js. Asegúrate de tener Node.js instalado.", "MacDeck")
    }
}

# Start server if not already listening
if ($null -eq (Get-Health)) {
    Start-MacDeckServer
}

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = New-MacDeckIcon
$tray.Text = "MacDeck — Stream Deck para Android y PC"
$tray.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$statusItem = $menu.Items.Add("Iniciando MacDeck...")
$statusItem.Enabled = $false

$clientsItem = $menu.Items.Add("Móviles conectados: 0")
$clientsItem.Enabled = $false

[void]$menu.Items.Add("-")

$openItem = $menu.Items.Add("Abrir MacDeck Studio (Editor y QR)")
$openItem.Add_Click({ Start-Process $StudioUrl })

$copyItem = $menu.Items.Add("Copiar enlace para Android")
$copyItem.Add_Click({
    if ($null -ne $script:LatestHealth -and $script:LatestHealth.pairingUrl) {
        [System.Windows.Forms.Clipboard]::SetText($script:LatestHealth.pairingUrl)
        $tray.ShowBalloonTip(2000, "MacDeck", "Enlace para Android copiado al portapapeles", [System.Windows.Forms.ToolTipIcon]::Info)
    }
})

[void]$menu.Items.Add("-")

$fwItem = $menu.Items.Add("Abrir Firewall de Windows (puerto $Port)")
$fwItem.Add_Click({
    $fwBat = Join-Path $PSScriptRoot 'abrir-firewall.bat'
    if (Test-Path $fwBat) {
        Start-Process -FilePath $fwBat -Verb RunAs
    }
})

$restartItem = $menu.Items.Add("Reiniciar servidor")
$restartItem.Add_Click({
    $statusItem.Text = "Reiniciando servidor..."
    Start-MacDeckServer
})

[void]$menu.Items.Add("-")

$quitItem = $menu.Items.Add("Salir de MacDeck")
$quitItem.Add_Click({
    $timer.Stop()
    Stop-OwnedServer
    $tray.Visible = $false
    $tray.Dispose()
    [System.Windows.Forms.Application]::Exit()
})

$tray.ContextMenuStrip = $menu
$tray.Add_DoubleClick({ Start-Process $StudioUrl })

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 3000
$timer.Add_Tick({
    $h = Get-Health
    $script:LatestHealth = $h
    if ($null -ne $h -and $h.ok) {
        $statusItem.Text = "Activo en $($h.lanIp):$($h.port)"
        $obsTxt = if ($h.obsConnected) { " · OBS OK" } else { "" }
        $clientsItem.Text = "Móviles conectados: $($h.connectedDecks)$obsTxt"
    } else {
        $statusItem.Text = "Servidor detenido"
        $clientsItem.Text = "Móviles conectados: 0"
    }
})
$timer.Start()

$tray.ShowBalloonTip(2500, "MacDeck activo", "Haz clic derecho en el icono para abrir el editor y el código QR.", [System.Windows.Forms.ToolTipIcon]::Info)

[System.Windows.Forms.Application]::Run()
