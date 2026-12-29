import React, { PureComponent } from 'react'

// Название в образе света и пояснение — привычное музыкальное название.
// Пояснения полупрозрачные и выключаются кнопкой «( )» наверху
export default class Term extends PureComponent {
  render() {
    const { item } = this.props
    if (!item.optic) return item.name

    return (
      <>
        {item.optic}
        <span className="term"> ({item.name.toLowerCase()})</span>
      </>
    )
  }
}
