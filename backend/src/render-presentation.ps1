param([string]$InputFile, [string]$OutputDirectory)
$ErrorActionPreference = "Stop"
$app = $null
$deck = $null
try {
  $app = New-Object -ComObject PowerPoint.Application
  $app.AutomationSecurity = 3
  $deck = $app.Presentations.Open($InputFile, -1, 0, 0)
  if ($deck.Slides.Count -gt 40) { throw "Use up to 40 slides." }
  $slides = @()
  foreach ($slide in $deck.Slides) {
    $paragraphs = @()
    foreach ($shape in $slide.Shapes) {
      if ($shape.HasTextFrame -and $shape.TextFrame.HasText) {
        $paragraphs += $shape.TextFrame.TextRange.Text
      }
    }
    $file = "slide-" + $slide.SlideIndex + ".png"
    $height = [int](1200 * $deck.PageSetup.SlideHeight / $deck.PageSetup.SlideWidth)
    $slide.Export((Join-Path $OutputDirectory $file), "PNG", 1200, $height)
    $slides += @{ file = $file; text = ($paragraphs -join "`n"); number = $slide.SlideIndex; width = 1200; height = $height }
  }
  ConvertTo-Json -InputObject $slides -Depth 4 | Set-Content -LiteralPath (Join-Path $OutputDirectory "slides.json") -Encoding UTF8
} finally {
  if ($deck) { $deck.Close() }
  if ($app) { $app.Quit() }
}
